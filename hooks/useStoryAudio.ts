import AsyncStorage from '@react-native-async-storage/async-storage';
import { setAudioModeAsync } from 'expo-audio';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { bundledNarration } from '@/data/narration';
import { PlayableAudio, StoryAudio } from '@/types/audio';
import { deleteAudioFile, getAudioFileUri } from '@/lib/generateAudio';

const AUDIO_IDS_KEY = '@zhongguo/storyAudioIds';
const AUDIO_PREFIX = '@zhongguo/storyAudio/';

interface StoryAudioContextValue {
  hasAudio: (storyId: string) => boolean;
  /** True only for audio generated on this device, which is what can be cleared. */
  hasOwnAudio: (storyId: string) => boolean;
  /** The user's own recording if there is one, else the one shipped with the app. */
  getAudio: (storyId: string) => PlayableAudio | undefined;
  setAudio: (audio: StoryAudio) => Promise<void>;
  removeAudio: (storyId: string) => Promise<void>;
  isLoaded: boolean;
}

const StoryAudioContext = createContext<StoryAudioContextValue | null>(null);

export function StoryAudioProvider({ children }: { children: React.ReactNode }) {
  const [audioMap, setAudioMap] = useState<Record<string, StoryAudio>>({});
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    // Make sure ElevenLabs playback isn't muted by the iOS silent switch.
    setAudioModeAsync({ playsInSilentMode: true }).catch((e) =>
      console.warn('Failed to set audio mode', e),
    );
  }, []);

  useEffect(() => {
    async function load() {
      try {
        const idsJson = await AsyncStorage.getItem(AUDIO_IDS_KEY);
        const ids: string[] = idsJson ? JSON.parse(idsJson) : [];
        if (ids.length === 0) return;
        const pairs = await AsyncStorage.multiGet(ids.map((id) => AUDIO_PREFIX + id));
        const map: Record<string, StoryAudio> = {};
        for (const [, value] of pairs) {
          if (!value) continue;
          try {
            const parsed = JSON.parse(value) as StoryAudio;
            if (parsed?.storyId) map[parsed.storyId] = parsed;
          } catch (e) {
            console.error('Failed to parse story audio', e);
          }
        }
        setAudioMap(map);
      } catch (e) {
        console.error('Failed to load story audio index', e);
      } finally {
        setIsLoaded(true);
      }
    }
    load();
  }, []);

  const persistIds = useCallback(async (map: Record<string, StoryAudio>) => {
    const ids = Object.keys(map);
    await AsyncStorage.setItem(AUDIO_IDS_KEY, JSON.stringify(ids));
  }, []);

  const setAudio = useCallback(
    async (audio: StoryAudio) => {
      await AsyncStorage.setItem(AUDIO_PREFIX + audio.storyId, JSON.stringify(audio));
      setAudioMap((prev) => {
        const next = { ...prev, [audio.storyId]: audio };
        persistIds(next).catch((e) => console.error('Failed to persist audio ids', e));
        return next;
      });
    },
    [persistIds],
  );

  const removeAudio = useCallback(
    async (storyId: string) => {
      deleteAudioFile(storyId);
      await AsyncStorage.removeItem(AUDIO_PREFIX + storyId);
      setAudioMap((prev) => {
        if (!(storyId in prev)) return prev;
        const next = { ...prev };
        delete next[storyId];
        persistIds(next).catch((e) => console.error('Failed to persist audio ids', e));
        return next;
      });
    },
    [persistIds],
  );

  const hasOwnAudio = useCallback((id: string) => id in audioMap, [audioMap]);
  const hasAudio = useCallback((id: string) => id in audioMap || id in bundledNarration, [audioMap]);
  const getAudio = useCallback(
    (id: string): PlayableAudio | undefined => {
      const own = audioMap[id];
      if (!own) return bundledNarration[id];
      // From the id, not the persisted `audioPath`: that absolute path can go
      // stale if the document directory moves.
      return { source: getAudioFileUri(id), sentenceTimestamps: own.sentenceTimestamps };
    },
    [audioMap],
  );

  const value: StoryAudioContextValue = {
    hasAudio,
    hasOwnAudio,
    getAudio,
    setAudio,
    removeAudio,
    isLoaded,
  };

  return React.createElement(StoryAudioContext.Provider, { value }, children);
}

export function useStoryAudio(): StoryAudioContextValue {
  const ctx = useContext(StoryAudioContext);
  if (!ctx) {
    throw new Error('useStoryAudio must be used within a StoryAudioProvider');
  }
  return ctx;
}
