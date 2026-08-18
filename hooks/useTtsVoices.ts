import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Speech from 'expo-speech';
import { useSettings } from '@/hooks/useSettings';

export interface VoiceOption {
  identifier: string | null;
  name: string;
  language: string;
  quality: string;
}

export const SYSTEM_DEFAULT_VOICE: VoiceOption = {
  identifier: null,
  name: 'System Default',
  language: 'zh-CN',
  quality: '',
};

/** Spoken back when a voice is picked, so the choice is audible immediately. */
const PREVIEW_TEXT = '你好';

interface UseTtsVoices {
  /** System default first, then every installed Chinese voice. */
  voices: VoiceOption[];
  /** True until the first (possibly retried) enumeration finishes. */
  isLoading: boolean;
  /** Display name of the currently selected voice. */
  selectedVoiceName: string;
  /** Persist the choice and speak a short preview. */
  selectVoice: (voice: VoiceOption) => void;
}

/**
 * Shared Chinese-voice enumeration for the Settings screen and the in-reader
 * options sheet. Android reports an empty voice list until its TTS engine is
 * ready, hence the retry.
 */
export function useTtsVoices(retries: number = 2): UseTtsVoices {
  const { settings, setSetting } = useSettings();
  const [voices, setVoices] = useState<VoiceOption[]>([SYSTEM_DEFAULT_VOICE]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      for (let attempt = 0; attempt < retries; attempt++) {
        let available: Speech.Voice[] = [];
        try {
          available = await Speech.getAvailableVoicesAsync();
        } catch (e) {
          console.warn('Failed to list TTS voices', e);
        }
        const chinese = available
          .filter((v) => v.language.startsWith('zh'))
          .sort((a, b) => {
            if (a.quality !== b.quality) return a.quality === 'Enhanced' ? -1 : 1;
            return a.name.localeCompare(b.name);
          })
          .map((v) => ({
            identifier: v.identifier,
            name: v.name,
            language: v.language,
            quality: v.quality === 'Enhanced' ? 'Enhanced' : '',
          }));

        if (chinese.length > 0 || attempt === retries - 1) {
          if (!cancelled) {
            setVoices([SYSTEM_DEFAULT_VOICE, ...chinese]);
            setIsLoading(false);
          }
          return;
        }
        // The engine may still be warming up — wait and ask again.
        await new Promise((r) => setTimeout(r, 500));
        if (cancelled) return;
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [retries]);

  const selectVoice = useCallback(
    (voice: VoiceOption) => {
      setSetting('ttsVoiceIdentifier', voice.identifier);
      Speech.stop();
      Speech.speak(PREVIEW_TEXT, {
        language: 'zh-CN',
        rate: 0.8,
        ...(voice.identifier ? { voice: voice.identifier } : {}),
      });
    },
    [setSetting],
  );

  const selectedVoiceName = useMemo(
    () =>
      voices.find((v) => v.identifier === settings.ttsVoiceIdentifier)?.name ??
      SYSTEM_DEFAULT_VOICE.name,
    [voices, settings.ttsVoiceIdentifier],
  );

  return { voices, isLoading, selectedVoiceName, selectVoice };
}
