import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const PROGRESS_KEY = '@zhongguo/storyProgress';

interface StoryProgressContextValue {
  getProgress: (storyId: string) => number;
  hasProgress: (storyId: string) => boolean;
  setProgress: (storyId: string, index: number) => void;
  removeProgress: (storyId: string) => void;
  isLoaded: boolean;
}

const StoryProgressContext = createContext<StoryProgressContextValue | null>(null);

export function StoryProgressProvider({ children }: { children: React.ReactNode }) {
  const [progressMap, setProgressMap] = useState<Record<string, number>>({});
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const json = await AsyncStorage.getItem(PROGRESS_KEY);
        if (json) {
          setProgressMap(JSON.parse(json) as Record<string, number>);
        }
      } catch (e) {
        console.error('Failed to load story progress from AsyncStorage', e);
      } finally {
        setIsLoaded(true);
      }
    }
    load();
  }, []);

  const getProgress = useCallback(
    (storyId: string): number => {
      return progressMap[storyId] ?? 0;
    },
    [progressMap],
  );

  const hasProgress = useCallback(
    (storyId: string): boolean => {
      return storyId in progressMap;
    },
    [progressMap],
  );

  const setProgress = useCallback(
    (storyId: string, index: number) => {
      setProgressMap((prev) => {
        const next = { ...prev, [storyId]: index };
        AsyncStorage.setItem(PROGRESS_KEY, JSON.stringify(next)).catch((e) =>
          console.error('Failed to persist story progress', e),
        );
        return next;
      });
    },
    [],
  );

  const removeProgress = useCallback(
    (storyId: string) => {
      setProgressMap((prev) => {
        if (!(storyId in prev)) return prev;
        const next = { ...prev };
        delete next[storyId];
        AsyncStorage.setItem(PROGRESS_KEY, JSON.stringify(next)).catch((e) =>
          console.error('Failed to persist story progress', e),
        );
        return next;
      });
    },
    [],
  );

  const value: StoryProgressContextValue = {
    getProgress,
    hasProgress,
    setProgress,
    removeProgress,
    isLoaded,
  };

  return React.createElement(StoryProgressContext.Provider, { value }, children);
}

export function useStoryProgress(): StoryProgressContextValue {
  const context = useContext(StoryProgressContext);
  if (!context) {
    throw new Error('useStoryProgress must be used within a StoryProgressProvider');
  }
  return context;
}
