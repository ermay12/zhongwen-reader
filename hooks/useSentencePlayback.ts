import { useCallback, useEffect, useRef } from 'react';
import { useAudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { Sentence } from '@/types/story';
import { useSettings } from '@/hooks/useSettings';
import { useStoryAudio } from '@/hooks/useStoryAudio';
import { getAudioFileUri } from '@/lib/generateAudio';

export interface SentencePlayback {
  /** Plays sentence at `index` via ElevenLabs audio if available, else TTS. */
  play: (index: number) => void;
  /** Stops both audio and TTS. */
  stop: () => void;
  /** True when the story has ElevenLabs audio bound to it. */
  hasAudio: boolean;
}

/**
 * Single source of truth for sentence-level playback inside the story reader.
 * Word-level taps still go through `Speech.speak` directly elsewhere — only
 * sentence-scoped playback consults this hook.
 */
export function useSentencePlayback(
  storyId: string | undefined,
  sentences: Sentence[],
): SentencePlayback {
  const { settings } = useSettings();
  const { getAudio } = useStoryAudio();
  const audio = storyId ? getAudio(storyId) : undefined;
  // From the id, not the persisted `audio.audioPath`: that absolute path can
  // go stale if the document directory moves.
  const player = useAudioPlayer(
    audio && storyId ? getAudioFileUri(storyId) : null,
  );
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    if (pauseTimerRef.current) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    Speech.stop();
    if (audio) {
      try {
        player.pause();
      } catch {
        // player may not be ready
      }
    }
  }, [audio, player]);

  const play = useCallback(
    (index: number) => {
      stop();
      const sentence = sentences[index];
      if (!sentence) return;

      if (audio) {
        const range = audio.sentenceTimestamps[index];
        if (!range) return;
        // expo-audio caps playbackRate at 0.1–2.0 on Android; iOS is 0.0–2.0.
        const rate = Math.max(0.1, Math.min(2.0, settings.sentencePlaybackRate));
        // Wall-clock duration of the segment after rate scaling.
        const durationMs = Math.max(0, ((range.endSeconds - range.startSeconds) / rate) * 1000);
        // The `playbackRate` property on iOS/Android is read-only from JS — only
        // setPlaybackRate() actually applies. On iOS it must run before play()
        // so play() picks it up via `currentRate` instead of falling back to 1.0.
        try {
          player.setPlaybackRate(rate);
        } catch {
          // ignore — defaults to 1.0
        }
        player
          .seekTo(range.startSeconds)
          .then(() => {
            try {
              player.setPlaybackRate(rate);
            } catch {
              // ignore
            }
            player.play();
            // Buffer a small tail so the last syllable doesn't get clipped.
            pauseTimerRef.current = setTimeout(() => {
              try {
                player.pause();
              } catch {
                // ignore
              }
              pauseTimerRef.current = null;
            }, durationMs + 80);
          })
          .catch((e) => console.warn('Audio seekTo failed', e));
        return;
      }

      Speech.speak(sentence.chineseText, {
        language: 'zh-CN',
        rate: settings.sentencePlaybackRate,
        ...(settings.ttsVoiceIdentifier ? { voice: settings.ttsVoiceIdentifier } : {}),
      });
    },
    [
      audio,
      player,
      sentences,
      settings.sentencePlaybackRate,
      settings.ttsVoiceIdentifier,
      stop,
    ],
  );

  useEffect(() => {
    return () => {
      if (pauseTimerRef.current) {
        clearTimeout(pauseTimerRef.current);
        pauseTimerRef.current = null;
      }
    };
  }, []);

  return { play, stop, hasAudio: !!audio };
}
