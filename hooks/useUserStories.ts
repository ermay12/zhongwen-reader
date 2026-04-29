import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Story } from '@/types/story';
import { stories as staticStories } from '@/data/storyIndex';
import { useDictionary } from '@/hooks/useDictionary';
import { useStoryAudio } from '@/hooks/useStoryAudio';
import { useStoryProgress } from '@/hooks/useStoryProgress';

const USER_STORY_IDS_KEY = '@zhongguo/userStoryIds';
const USER_STORY_PREFIX = '@zhongguo/userStory/';

interface UserStoriesContextValue {
  userStories: Story[];
  allStories: Story[];
  getStoryById: (id: string) => Story | undefined;
  addUserStory: (story: Story) => Promise<void>;
  removeUserStory: (id: string) => Promise<void>;
  isLoaded: boolean;
}

const UserStoriesContext = createContext<UserStoriesContextValue | null>(null);

export function UserStoriesProvider({ children }: { children: React.ReactNode }) {
  const [userStories, setUserStories] = useState<Story[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const { purgeStory } = useDictionary();
  const { removeProgress } = useStoryProgress();
  const { removeAudio } = useStoryAudio();

  useEffect(() => {
    async function load() {
      try {
        const idsJson = await AsyncStorage.getItem(USER_STORY_IDS_KEY);
        const ids: string[] = idsJson ? JSON.parse(idsJson) : [];
        if (ids.length === 0) {
          return;
        }
        const keys = ids.map((id) => USER_STORY_PREFIX + id);
        const pairs = await AsyncStorage.multiGet(keys);
        const loaded: Story[] = [];
        for (const [, value] of pairs) {
          if (!value) continue;
          try {
            loaded.push(JSON.parse(value) as Story);
          } catch (e) {
            console.error('Failed to parse user story', e);
          }
        }
        setUserStories(loaded);
      } catch (e) {
        console.error('Failed to load user stories', e);
      } finally {
        setIsLoaded(true);
      }
    }
    load();
  }, []);

  const persistIds = useCallback(async (stories: Story[]) => {
    const ids = stories.map((s) => s.id);
    await AsyncStorage.setItem(USER_STORY_IDS_KEY, JSON.stringify(ids));
  }, []);

  const addUserStory = useCallback(
    async (story: Story) => {
      await AsyncStorage.setItem(USER_STORY_PREFIX + story.id, JSON.stringify(story));
      setUserStories((prev) => {
        // If the id already exists, replace; otherwise prepend so the newest appears first.
        const existingIdx = prev.findIndex((s) => s.id === story.id);
        const next = existingIdx >= 0
          ? prev.map((s, i) => (i === existingIdx ? story : s))
          : [story, ...prev];
        persistIds(next).catch((e) => console.error('Failed to persist user story ids', e));
        return next;
      });
    },
    [persistIds],
  );

  const removeUserStory = useCallback(
    async (id: string) => {
      await AsyncStorage.removeItem(USER_STORY_PREFIX + id);
      await purgeStory(id);
      removeProgress(id);
      await removeAudio(id);
      setUserStories((prev) => {
        const next = prev.filter((s) => s.id !== id);
        persistIds(next).catch((e) => console.error('Failed to persist user story ids', e));
        return next;
      });
    },
    [persistIds, purgeStory, removeProgress, removeAudio],
  );

  const allStories = useMemo(
    () => [...userStories, ...staticStories],
    [userStories],
  );

  const getStoryById = useCallback(
    (id: string) => {
      return (
        userStories.find((s) => s.id === id) ??
        staticStories.find((s) => s.id === id)
      );
    },
    [userStories],
  );

  const value: UserStoriesContextValue = {
    userStories,
    allStories,
    getStoryById,
    addUserStory,
    removeUserStory,
    isLoaded,
  };

  return React.createElement(UserStoriesContext.Provider, { value }, children);
}

export function useUserStories(): UserStoriesContextValue {
  const context = useContext(UserStoriesContext);
  if (!context) {
    throw new Error('useUserStories must be used within a UserStoriesProvider');
  }
  return context;
}
