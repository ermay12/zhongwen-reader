import { useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const PROGRESS_KEY = '@zhongguo/storyProgress';

interface StoryProgressResult {
  getProgress: (storyId: string) => number;
  hasProgress: (storyId: string) => boolean;
  setProgress: (storyId: string, index: number) => void;
  isLoaded: boolean;
}

export function useStoryProgress(): StoryProgressResult {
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

  return { getProgress, hasProgress, setProgress, isLoaded };
}
