import React, { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AdvancedStage, WordStatus, nextStage, prevStage } from '@/types/words';
import { runChineseKeyMigration } from '@/hooks/migrations';

const SEEN_KEY = '@zhongguo/seenWords';
const LEARNED_KEY = '@zhongguo/learnedWords';
const STAGES_KEY = '@zhongguo/wordStages';
const DAILY_PROGRESS_KEY = '@zhongguo/dailyProgress';
const DAILY_CHARS_PROGRESS_KEY = '@zhongguo/dailyCharsProgress';

function collectWritingChars(stages: ReadonlyMap<string, AdvancedStage>): Set<string> {
  const chars = new Set<string>();
  for (const [chinese, stage] of stages) {
    if (stage === 'writing' || stage === 'mastered') {
      for (const c of chinese) chars.add(c);
    }
  }
  return chars;
}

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
  setAdvancedStage: (chinese: string, stage: AdvancedStage | null) => void;
  advanceStage: (chinese: string) => void;
  retreatStage: (chinese: string) => void;
  learnedCount: number;
  seenCount: number;
  charsLearnedCount: number;
  seenWordsSet: ReadonlySet<string>;
  learnedWordsSet: ReadonlySet<string>;
  advancedStagesMap: ReadonlyMap<string, AdvancedStage>;
  dailyProgress: DailyProgress;
  dailyCharsProgress: DailyProgress;
  isLoaded: boolean;
}

const WordStoreContext = createContext<WordStoreContextValue | null>(null);

export function WordStoreProvider({ children }: { children: React.ReactNode }) {
  const [seenWords, setSeenWords] = useState<Set<string>>(new Set());
  const [learnedWords, setLearnedWords] = useState<Set<string>>(new Set());
  const [advancedStages, setAdvancedStages] = useState<Map<string, AdvancedStage>>(new Map());
  const [dailyProgress, setDailyProgress] = useState<DailyProgress>({});
  const [dailyCharsProgress, setDailyCharsProgress] = useState<DailyProgress>({});
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        await runChineseKeyMigration();
        const [seenJson, learnedJson, stagesJson, dailyJson, dailyCharsJson] = await Promise.all([
          AsyncStorage.getItem(SEEN_KEY),
          AsyncStorage.getItem(LEARNED_KEY),
          AsyncStorage.getItem(STAGES_KEY),
          AsyncStorage.getItem(DAILY_PROGRESS_KEY),
          AsyncStorage.getItem(DAILY_CHARS_PROGRESS_KEY),
        ]);
        if (seenJson) {
          setSeenWords(new Set(JSON.parse(seenJson) as string[]));
        }
        if (learnedJson) {
          setLearnedWords(new Set(JSON.parse(learnedJson) as string[]));
        }
        if (stagesJson) {
          const obj = JSON.parse(stagesJson) as Record<string, string>;
          const map = new Map<string, AdvancedStage>();
          let migrated = false;
          for (const [k, v] of Object.entries(obj)) {
            if (v === 'writing-guided' || v === 'writing-unguided') {
              map.set(k, 'writing');
              migrated = true;
            } else if (v === 'writing' || v === 'char-only' || v === 'mastered') {
              map.set(k, v as AdvancedStage);
            } else {
              migrated = true; // unknown legacy value dropped
            }
          }
          setAdvancedStages(map);
          if (migrated) {
            const newObj: Record<string, AdvancedStage> = {};
            for (const [k, val] of map) newObj[k] = val;
            AsyncStorage.setItem(STAGES_KEY, JSON.stringify(newObj)).catch((e) =>
              console.error('Failed to persist migrated word stages', e),
            );
          }
        }
        if (dailyJson) {
          setDailyProgress(JSON.parse(dailyJson) as DailyProgress);
        }
        if (dailyCharsJson) {
          setDailyCharsProgress(JSON.parse(dailyCharsJson) as DailyProgress);
        }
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
      const adv = advancedStages.get(chinese);
      if (adv) return adv;
      if (learnedWords.has(chinese)) return 'learned';
      if (seenWords.has(chinese)) return 'seen';
      return 'new';
    },
    [advancedStages, learnedWords, seenWords],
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

  const charsLearnedCount = useMemo(
    () => collectWritingChars(advancedStages).size,
    [advancedStages],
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
    setDailyCharsProgress((prev) => {
      if (prev[today] === charsLearnedCount) return prev;
      const next = { ...prev, [today]: charsLearnedCount };
      AsyncStorage.setItem(DAILY_CHARS_PROGRESS_KEY, JSON.stringify(next)).catch((e) =>
        console.error('Failed to persist daily chars progress', e),
      );
      return next;
    });
  }, [isLoaded, learnedWords, charsLearnedCount]);

  const persistStages = useCallback((map: Map<string, AdvancedStage>) => {
    const obj: Record<string, AdvancedStage> = {};
    for (const [k, v] of map) obj[k] = v;
    AsyncStorage.setItem(STAGES_KEY, JSON.stringify(obj)).catch((e) =>
      console.error('Failed to persist word stages', e),
    );
  }, []);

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
      setAdvancedStages((prev) => {
        if (!prev.has(chinese)) return prev;
        const next = new Map(prev);
        next.delete(chinese);
        persistStages(next);
        return next;
      });
    },
    [persistStages],
  );

  const setAdvancedStage = useCallback(
    (chinese: string, stage: AdvancedStage | null) => {
      if (!chinese) return;
      setAdvancedStages((prev) => {
        const currentlyHas = prev.has(chinese);
        if (stage === null && !currentlyHas) return prev;
        if (stage !== null && prev.get(chinese) === stage) return prev;
        const next = new Map(prev);
        if (stage === null) {
          next.delete(chinese);
        } else {
          next.set(chinese, stage);
        }
        persistStages(next);
        return next;
      });
      if (stage !== null) {
        // Ensure learned/seen invariants.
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
      }
    },
    [persistStages],
  );

  const advanceStage = useCallback(
    (chinese: string) => {
      if (!chinese) return;
      const current = getWordStatus(chinese);
      const next = nextStage(current);
      if (!next) return;
      if (next === 'seen') {
        markSeen(chinese);
      } else if (next === 'learned') {
        markLearned(chinese);
      } else {
        setAdvancedStage(chinese, next as AdvancedStage);
      }
    },
    [getWordStatus, markSeen, markLearned, setAdvancedStage],
  );

  const retreatStage = useCallback(
    (chinese: string) => {
      if (!chinese) return;
      const current = getWordStatus(chinese);
      const prev = prevStage(current);
      if (!prev) return;
      if (prev === 'new') {
        // Not currently reachable from regress UI, but keep symmetric.
        return;
      }
      if (prev === 'seen') {
        unmarkLearned(chinese);
      } else if (prev === 'learned') {
        setAdvancedStage(chinese, null);
      } else {
        setAdvancedStage(chinese, prev as AdvancedStage);
      }
    },
    [getWordStatus, unmarkLearned, setAdvancedStage],
  );

  const value: WordStoreContextValue = {
    getWordStatus,
    markSeen,
    markLearned,
    unmarkLearned,
    setAdvancedStage,
    advanceStage,
    retreatStage,
    learnedCount: learnedWords.size,
    seenCount: seenWords.size,
    charsLearnedCount,
    seenWordsSet: seenWords,
    learnedWordsSet: learnedWords,
    advancedStagesMap: advancedStages,
    dailyProgress,
    dailyCharsProgress,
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
