import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WordStatus } from '@/types/words';

const SEEN_KEY = '@zhongguo/seenWords';
const LEARNED_KEY = '@zhongguo/learnedWords';
const DAILY_PROGRESS_KEY = '@zhongguo/dailyProgress';

// Removed in the SRS redesign — wipe on first load so old data isn't orphaned.
const RETIRED_KEYS = ['@zhongguo/wordStages', '@zhongguo/dailyCharsProgress'];

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface DailyProgress {
  [date: string]: number;
}

interface WordStoreContextValue {
  getWordStatus: (chinese: string) => WordStatus;
  markSeen: (chinese: string) => void;
  markLearned: (chinese: string) => void;
  unmarkLearned: (chinese: string) => void;
  learnedCount: number;
  seenCount: number;
  seenWordsSet: ReadonlySet<string>;
  learnedWordsSet: ReadonlySet<string>;
  dailyProgress: DailyProgress;
  isLoaded: boolean;
}

const WordStoreContext = createContext<WordStoreContextValue | null>(null);

export function WordStoreProvider({ children }: { children: React.ReactNode }) {
  const [seenWords, setSeenWords] = useState<Set<string>>(new Set());
  const [learnedWords, setLearnedWords] = useState<Set<string>>(new Set());
  const [dailyProgress, setDailyProgress] = useState<DailyProgress>({});
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const [seenJson, learnedJson, dailyJson] = await Promise.all([
          AsyncStorage.getItem(SEEN_KEY),
          AsyncStorage.getItem(LEARNED_KEY),
          AsyncStorage.getItem(DAILY_PROGRESS_KEY),
        ]);
        if (seenJson) {
          setSeenWords(new Set(JSON.parse(seenJson) as string[]));
        }
        if (learnedJson) {
          setLearnedWords(new Set(JSON.parse(learnedJson) as string[]));
        }
        if (dailyJson) {
          setDailyProgress(JSON.parse(dailyJson) as DailyProgress);
        }
        AsyncStorage.multiRemove(RETIRED_KEYS).catch((e) =>
          console.error('Failed to clear retired word-store keys', e),
        );
      } catch (e) {
        console.error('Failed to load word store from AsyncStorage', e);
      } finally {
        setIsLoaded(true);
      }
    }
    load();
  }, []);

  const getWordStatus = useCallback(
    (chinese: string): WordStatus => {
      if (learnedWords.has(chinese)) return 'learned';
      if (seenWords.has(chinese)) return 'seen';
      return 'new';
    },
    [learnedWords, seenWords],
  );

  const markSeen = useCallback(
    (chinese: string) => {
      if (!chinese) return;
      setSeenWords((prev) => {
        if (prev.has(chinese)) return prev;
        const next = new Set(prev);
        next.add(chinese);
        AsyncStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(next))).catch(
          (e) => console.error('Failed to persist seen words', e),
        );
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    if (!isLoaded) return;
    const today = getTodayKey();
    const wordsCount = learnedWords.size;
    setDailyProgress((prev) => {
      if (prev[today] === wordsCount) return prev;
      const next = { ...prev, [today]: wordsCount };
      AsyncStorage.setItem(DAILY_PROGRESS_KEY, JSON.stringify(next)).catch((e) =>
        console.error('Failed to persist daily progress', e),
      );
      return next;
    });
  }, [isLoaded, learnedWords]);

  const markLearned = useCallback(
    (chinese: string) => {
      if (!chinese) return;
      setLearnedWords((prev) => {
        if (prev.has(chinese)) return prev;
        const next = new Set(prev);
        next.add(chinese);
        AsyncStorage.setItem(LEARNED_KEY, JSON.stringify(Array.from(next))).catch(
          (e) => console.error('Failed to persist learned words', e),
        );
        return next;
      });
      setSeenWords((prev) => {
        if (prev.has(chinese)) return prev;
        const next = new Set(prev);
        next.add(chinese);
        AsyncStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(next))).catch(
          (e) => console.error('Failed to persist seen words', e),
        );
        return next;
      });
    },
    [],
  );

  const unmarkLearned = useCallback(
    (chinese: string) => {
      if (!chinese) return;
      setLearnedWords((prev) => {
        if (!prev.has(chinese)) return prev;
        const next = new Set(prev);
        next.delete(chinese);
        AsyncStorage.setItem(LEARNED_KEY, JSON.stringify(Array.from(next))).catch(
          (e) => console.error('Failed to persist learned words', e),
        );
        return next;
      });
    },
    [],
  );

  const value: WordStoreContextValue = {
    getWordStatus,
    markSeen,
    markLearned,
    unmarkLearned,
    learnedCount: learnedWords.size,
    seenCount: seenWords.size,
    seenWordsSet: seenWords,
    learnedWordsSet: learnedWords,
    dailyProgress,
    isLoaded,
  };

  return React.createElement(WordStoreContext.Provider, { value }, children);
}

export function useWordStore(): WordStoreContextValue {
  const context = useContext(WordStoreContext);
  if (!context) {
    throw new Error('useWordStore must be used within a WordStoreProvider');
  }
  return context;
}
