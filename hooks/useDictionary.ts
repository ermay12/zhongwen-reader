import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { stories } from '@/data/storyIndex';
import { Word } from '@/types/story';
import { runChineseKeyMigration } from '@/hooks/migrations';

const DICT_PREFIX = '@zhongguo/dictionary/';
const MIGRATION_KEY = '@zhongguo/dictionaryMigrated';
const PROGRESS_KEY = '@zhongguo/storyProgress';

/** Maps storyId -> array of sentence indices where the word appears */
export type DictionaryEntry = Record<string, number[]>;

interface DictionaryContextValue {
  /** Index all words in a sentence into the persistent dictionary */
  indexSentence: (storyId: string, sentenceIndex: number, words: Word[]) => void;
  /** Batch-lookup dictionary entries for multiple words (by chinese character) */
  lookupWords: (chineseKeys: string[]) => Promise<Map<string, DictionaryEntry>>;
  /** Remove all references to a story from every dictionary entry. */
  purgeStory: (storyId: string) => Promise<void>;
  /** True once migration is complete and the dictionary is ready to use */
  isReady: boolean;
}

const DictionaryContext = createContext<DictionaryContextValue | null>(null);

export function DictionaryProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    async function migrate() {
      try {
        await runChineseKeyMigration();

        const migrated = await AsyncStorage.getItem(MIGRATION_KEY);
        if (migrated === 'true') {
          setIsReady(true);
          return;
        }

        // Read story progress directly from AsyncStorage (avoids context dependency)
        const progressJson = await AsyncStorage.getItem(PROGRESS_KEY);
        const progressMap: Record<string, number> = progressJson
          ? JSON.parse(progressJson)
          : {};

        // Build dictionary entries in memory for all completed stories
        const dict = new Map<string, DictionaryEntry>();

        for (const story of stories) {
          const progress = progressMap[story.id];
          if (progress === undefined || progress < story.sentences.length - 1) continue;

          for (let si = 0; si < story.sentences.length; si++) {
            for (const word of story.sentences[si].words) {
              if (!word.chinese || !word.normalizedPinyin) continue;

              let entry = dict.get(word.chinese);
              if (!entry) {
                entry = {};
                dict.set(word.chinese, entry);
              }
              if (!entry[story.id]) {
                entry[story.id] = [];
              }
              if (!entry[story.id].includes(si)) {
                entry[story.id].push(si);
              }
            }
          }
        }

        // Batch write to AsyncStorage
        const pairs: [string, string][] = [];
        for (const [chinese, entry] of dict) {
          pairs.push([DICT_PREFIX + chinese, JSON.stringify(entry)]);
        }

        if (pairs.length > 0) {
          await AsyncStorage.multiSet(pairs);
        }
        await AsyncStorage.setItem(MIGRATION_KEY, 'true');
      } catch (e) {
        console.error('Dictionary migration failed', e);
      } finally {
        setIsReady(true);
      }
    }

    migrate();
  }, []);

  const indexSentence = useCallback(
    (storyId: string, sentenceIndex: number, words: Word[]) => {
      // Fire-and-forget async update
      (async () => {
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
      })();
    },
    [],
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

  const purgeStory = useCallback(async (storyId: string) => {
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
  }, []);

  const value: DictionaryContextValue = {
    indexSentence,
    lookupWords,
    purgeStory,
    isReady,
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
