import React, { createContext, useContext, useCallback, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Word } from '@/types/story';

const DICT_PREFIX = '@zhongguo/dictionary/';

// Legacy migration flags. Migrations are gone; clear the keys on startup so
// they're free to be reused for future migrations.
const LEGACY_MIGRATION_KEYS = [
  '@zhongguo/dictionaryMigrated',
  '@zhongguo/chineseKeyMigrated',
];

/** Maps storyId -> array of sentence indices where the word appears */
export type DictionaryEntry = Record<string, number[]>;

interface DictionaryContextValue {
  /** Index all words in a sentence into the persistent dictionary */
  indexSentence: (storyId: string, sentenceIndex: number, words: Word[]) => void;
  /** Batch-lookup dictionary entries for multiple words (by chinese character) */
  lookupWords: (chineseKeys: string[]) => Promise<Map<string, DictionaryEntry>>;
  /** Remove all references to a story from every dictionary entry. */
  purgeStory: (storyId: string) => Promise<void>;
}

const DictionaryContext = createContext<DictionaryContextValue | null>(null);

export function DictionaryProvider({ children }: { children: React.ReactNode }) {
  // Every mutation is a read-modify-write over the same keys, so they have to
  // run one at a time — two sentences indexed concurrently (fast swiping, or a
  // delete racing an index) would otherwise read the same "before" value and
  // the second write would drop the first one's update.
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const enqueue = useCallback((task: () => Promise<void>): Promise<void> => {
    const next = writeQueue.current.then(task, task);
    writeQueue.current = next.catch(() => {});
    return next;
  }, []);

  useEffect(() => {
    AsyncStorage.multiRemove(LEGACY_MIGRATION_KEYS).catch((e) =>
      console.error('Failed to clear legacy migration flags', e),
    );
  }, []);

  const indexSentence = useCallback(
    (storyId: string, sentenceIndex: number, words: Word[]) => {
      // Fire-and-forget, but serialized behind any in-flight dictionary write.
      enqueue(async () => {
        try {
          const uniqueChinese = [
            ...new Set(
              words
                .filter((w) => w.chinese && w.normalizedPinyin)
                .map((w) => w.chinese),
            ),
          ];

          if (uniqueChinese.length === 0) return;

          const keys = uniqueChinese.map((c) => DICT_PREFIX + c);
          const existing = await AsyncStorage.multiGet(keys);

          const updates: [string, string][] = [];
          for (let i = 0; i < uniqueChinese.length; i++) {
            const key = keys[i];
            const currentValue = existing[i][1];
            const entry: DictionaryEntry = currentValue ? JSON.parse(currentValue) : {};

            if (!entry[storyId]) {
              entry[storyId] = [];
            }
            if (!entry[storyId].includes(sentenceIndex)) {
              entry[storyId].push(sentenceIndex);
              updates.push([key, JSON.stringify(entry)]);
            }
          }

          if (updates.length > 0) {
            await AsyncStorage.multiSet(updates);
          }
        } catch (e) {
          console.error('Failed to index sentence', e);
        }
      });
    },
    [enqueue],
  );

  const lookupWords = useCallback(
    async (chineseKeys: string[]): Promise<Map<string, DictionaryEntry>> => {
      const result = new Map<string, DictionaryEntry>();
      if (chineseKeys.length === 0) return result;

      const keys = chineseKeys.map((c) => DICT_PREFIX + c);
      const entries = await AsyncStorage.multiGet(keys);

      for (let i = 0; i < chineseKeys.length; i++) {
        const value = entries[i][1];
        if (value) {
          result.set(chineseKeys[i], JSON.parse(value));
        }
      }

      return result;
    },
    [],
  );

  const purgeStory = useCallback(
    async (storyId: string) => {
      await enqueue(async () => {
        try {
          const allKeys = await AsyncStorage.getAllKeys();
          const dictKeys = allKeys.filter((k) => k.startsWith(DICT_PREFIX));
          if (dictKeys.length === 0) return;

          const pairs = await AsyncStorage.multiGet(dictKeys);
          const updates: [string, string][] = [];
          const removals: string[] = [];

          for (const [key, value] of pairs) {
            if (!value) continue;
            let entry: DictionaryEntry;
            try {
              entry = JSON.parse(value);
            } catch {
              continue;
            }
            if (!(storyId in entry)) continue;
            delete entry[storyId];
            if (Object.keys(entry).length === 0) {
              removals.push(key);
            } else {
              updates.push([key, JSON.stringify(entry)]);
            }
          }

          if (updates.length > 0) await AsyncStorage.multiSet(updates);
          if (removals.length > 0) await AsyncStorage.multiRemove(removals);
        } catch (e) {
          console.error('Failed to purge story from dictionary', e);
        }
      });
    },
    [enqueue],
  );

  const value: DictionaryContextValue = {
    indexSentence,
    lookupWords,
    purgeStory,
  };

  return React.createElement(DictionaryContext.Provider, { value }, children);
}

export function useDictionary(): DictionaryContextValue {
  const context = useContext(DictionaryContext);
  if (!context) {
    throw new Error('useDictionary must be used within a DictionaryProvider');
  }
  return context;
}
