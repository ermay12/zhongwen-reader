import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useDictionary } from '@/hooks/useDictionary';
import { useUserStories } from '@/hooks/useUserStories';
import { useWordStore } from '@/hooks/useWordStore';
import {
  emptySrsState,
  getCharacterLevel,
  pickNext,
  recordReview,
  removeCharacter,
} from '@/lib/spacedRepetition';
import { SrsCandidate, SrsLevel, SrsMode, SrsState } from '@/types/spacedRepetition';
import { Word } from '@/types/story';
import { DailyProgress } from '@/hooks/useWordStore';

const READING_KEY = '@zhongguo/srs/reading';
const WRITING_KEY = '@zhongguo/srs/writing';
const DAILY_READING_KEY = '@zhongguo/dailySrsReading';
const DAILY_WRITING_KEY = '@zhongguo/dailySrsWriting';

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface PickOutcome {
  character: string;
  pinyin: string;
  english: string;
  isNew: boolean;
}

interface SpacedRepetitionContextValue {
  isLoaded: boolean;
  readingState: SrsState;
  writingState: SrsState;
  /** Cached candidate pool (chars from learned words, ordered by frequency desc). */
  candidates: SrsCandidate[];
  /** Recompute the candidate pool from current learned words + dictionary. Call before a practice session. */
  refreshCandidates: () => Promise<void>;
  /** Pick the next character for the given mode. Returns null when there's nothing to practice. */
  pickNextFor: (mode: SrsMode) => PickOutcome | null;
  /**
   * Record the level chosen by the user for the just-reviewed character. When
   * the character is not yet in the SRS pool, `meta` (pinyin/english) must be
   * provided so the picker can render it later — otherwise the meta from
   * whatever introduced the char is preserved.
   */
  recordReviewFor: (
    mode: SrsMode,
    character: string,
    level: SrsLevel,
    meta?: { pinyin: string; english: string },
  ) => void;
  /**
   * Remove a character from the SRS pool and suppress it ("Don't study"), so
   * the picker won't reintroduce it from the candidate pool. Picking a level
   * for it again lifts the suppression.
   */
  removeCharacterFor: (mode: SrsMode, character: string) => void;
  /** Reading level for a character, or undefined if it's not yet in the SRS pool. */
  readingLevelFor: (character: string) => SrsLevel | undefined;
  /** Writing level for a character. */
  writingLevelFor: (character: string) => SrsLevel | undefined;
  /** Number of chars at level 2 or 3 for each mode. */
  readingLevel2PlusCount: number;
  writingLevel2PlusCount: number;
  /** Daily counts of new level-2+ achievements per mode. */
  dailyReading: DailyProgress;
  dailyWriting: DailyProgress;
}

const SpacedRepetitionContext = createContext<SpacedRepetitionContextValue | null>(null);

function level2PlusCount(state: SrsState): number {
  let n = 0;
  for (const ch in state.characters) {
    if (state.characters[ch].level >= 2) n++;
  }
  return n;
}

export function SpacedRepetitionProvider({ children }: { children: React.ReactNode }) {
  const { learnedWordsSet, isLoaded: wordsLoaded } = useWordStore();
  const { lookupWords } = useDictionary();
  const { getStoryById, isLoaded: userStoriesLoaded } = useUserStories();

  const [readingState, setReadingState] = useState<SrsState>(emptySrsState());
  const [writingState, setWritingState] = useState<SrsState>(emptySrsState());
  const [dailyReading, setDailyReading] = useState<DailyProgress>({});
  const [dailyWriting, setDailyWriting] = useState<DailyProgress>({});
  const [candidates, setCandidates] = useState<SrsCandidate[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  // Refs mirror the latest state so back-to-back pickNextFor / recordReviewFor
  // calls (within one event handler, before React re-renders) see each other's
  // updates. The commit helpers below update the ref synchronously alongside
  // setState; the on-render assignment below is just a safety mirror.
  const readingRef = useRef(readingState);
  const writingRef = useRef(writingState);
  readingRef.current = readingState;
  writingRef.current = writingState;
  const candidatesRef = useRef(candidates);
  candidatesRef.current = candidates;

  const commitReading = useCallback((next: SrsState) => {
    readingRef.current = next;
    setReadingState(next);
    AsyncStorage.setItem(READING_KEY, JSON.stringify(next)).catch((e) =>
      console.error('Failed to persist reading SRS state', e),
    );
  }, []);
  const commitWriting = useCallback((next: SrsState) => {
    writingRef.current = next;
    setWritingState(next);
    AsyncStorage.setItem(WRITING_KEY, JSON.stringify(next)).catch((e) =>
      console.error('Failed to persist writing SRS state', e),
    );
  }, []);

  useEffect(() => {
    async function load() {
      try {
        const [readingJson, writingJson, dailyR, dailyW] = await Promise.all([
          AsyncStorage.getItem(READING_KEY),
          AsyncStorage.getItem(WRITING_KEY),
          AsyncStorage.getItem(DAILY_READING_KEY),
          AsyncStorage.getItem(DAILY_WRITING_KEY),
        ]);
        if (readingJson) setReadingState(JSON.parse(readingJson) as SrsState);
        if (writingJson) setWritingState(JSON.parse(writingJson) as SrsState);
        if (dailyR) setDailyReading(JSON.parse(dailyR) as DailyProgress);
        if (dailyW) setDailyWriting(JSON.parse(dailyW) as DailyProgress);
      } catch (e) {
        console.error('Failed to load SRS state', e);
      } finally {
        setIsLoaded(true);
      }
    }
    load();
  }, []);

  const persistDaily = useCallback((mode: SrsMode, daily: DailyProgress) => {
    const key = mode === 'reading' ? DAILY_READING_KEY : DAILY_WRITING_KEY;
    AsyncStorage.setItem(key, JSON.stringify(daily)).catch((e) =>
      console.error(`Failed to persist daily ${mode} progress`, e),
    );
  }, []);

  const refreshCandidates = useCallback(async () => {
    if (!wordsLoaded || !userStoriesLoaded) return;
    const learned = [...learnedWordsSet];
    if (learned.length === 0) {
      setCandidates([]);
      return;
    }
    const wordEntries = await lookupWords(learned);
    const charFreq = new Map<string, number>();
    const charPinyin = new Map<string, string>();
    const charEnglish = new Map<string, string>();

    for (const word of learned) {
      const entry = wordEntries.get(word);
      if (!entry) continue;
      let sentenceCount = 0;
      for (const indices of Object.values(entry)) sentenceCount += indices.length;
      if (sentenceCount === 0) continue;

      // Find one Word object so we can read its pinyin/english.
      let wordObj: Word | undefined;
      for (const [storyId, indices] of Object.entries(entry)) {
        const story = getStoryById(storyId);
        if (!story) continue;
        for (const si of indices) {
          const sentence = story.sentences[si];
          if (!sentence) continue;
          wordObj = sentence.words.find((w) => w.chinese === word);
          if (wordObj) break;
        }
        if (wordObj) break;
      }

      const chars = [...word];
      for (const ch of chars) {
        charFreq.set(ch, (charFreq.get(ch) ?? 0) + sentenceCount);
      }

      if (!wordObj) continue;

      // Single-character word: trivially map its chinese → pinyin/english.
      if (chars.length === 1) {
        const ch = chars[0];
        if (!charPinyin.has(ch)) charPinyin.set(ch, wordObj.displayPinyin.trim());
        if (!charEnglish.has(ch)) charEnglish.set(ch, wordObj.english);
        continue;
      }

      // Multi-char: try to split pinyin on whitespace and align with chars.
      const parts = wordObj.displayPinyin.trim().split(/\s+/).filter(Boolean);
      if (parts.length === chars.length) {
        for (let i = 0; i < chars.length; i++) {
          const ch = chars[i];
          if (!charPinyin.has(ch)) charPinyin.set(ch, parts[i]);
          if (!charEnglish.has(ch)) charEnglish.set(ch, wordObj.english);
        }
      }
    }

    const result: SrsCandidate[] = [];
    for (const [ch, freq] of charFreq) {
      const pinyin = charPinyin.get(ch);
      if (!pinyin) continue;
      result.push({
        character: ch,
        pinyin,
        english: charEnglish.get(ch) ?? '',
        frequency: freq,
      });
    }
    result.sort((a, b) => b.frequency - a.frequency);
    candidatesRef.current = result;
    setCandidates(result);
  }, [learnedWordsSet, lookupWords, getStoryById, wordsLoaded, userStoriesLoaded]);

  // Build the pool once at startup so the Hanzi tab has something to show
  // immediately. It is NOT rebuilt on every learned-word change: that scans the
  // dictionary and every story, and marking words happens mid-story where the
  // result isn't even used. The Hanzi screens refresh on focus instead.
  const didInitialRefresh = useRef(false);
  useEffect(() => {
    if (!wordsLoaded || !userStoriesLoaded || didInitialRefresh.current) return;
    didInitialRefresh.current = true;
    refreshCandidates();
  }, [wordsLoaded, userStoriesLoaded, refreshCandidates]);

  const pickNextFor = useCallback((mode: SrsMode): PickOutcome | null => {
    const state = mode === 'reading' ? readingRef.current : writingRef.current;
    const result = pickNext(state, candidatesRef.current);
    if (!result) return null;
    if (mode === 'reading') commitReading(result.state);
    else commitWriting(result.state);
    return {
      character: result.character,
      pinyin: result.pinyin,
      english: result.english,
      isNew: result.isNew,
    };
  }, [commitReading, commitWriting]);

  const recordReviewFor = useCallback((
    mode: SrsMode,
    character: string,
    level: SrsLevel,
    meta?: { pinyin: string; english: string },
  ) => {
    const prevState = mode === 'reading' ? readingRef.current : writingRef.current;
    const prevLevel = prevState.characters[character]?.level;
    const wasL2Plus = (prevLevel ?? 0) >= 2;
    const willBeL2Plus = level >= 2;
    const reviewed = recordReview(prevState, character, level);
    const nextState: SrsState =
      meta && !prevState.meta[character]
        ? { ...reviewed, meta: { ...reviewed.meta, [character]: meta } }
        : reviewed;

    if (mode === 'reading') commitReading(nextState);
    else commitWriting(nextState);

    // Bump daily counter the first time a char crosses the L2 threshold for
    // this mode. We don't decrement when going back below — daily is meant to
    // capture forward progress.
    if (willBeL2Plus && !wasL2Plus) {
      const today = getTodayKey();
      if (mode === 'reading') {
        setDailyReading((prev) => {
          const baseline = level2PlusCount(nextState);
          const next = { ...prev, [today]: Math.max(prev[today] ?? 0, baseline) };
          persistDaily('reading', next);
          return next;
        });
      } else {
        setDailyWriting((prev) => {
          const baseline = level2PlusCount(nextState);
          const next = { ...prev, [today]: Math.max(prev[today] ?? 0, baseline) };
          persistDaily('writing', next);
          return next;
        });
      }
    }
  }, [commitReading, commitWriting, persistDaily]);

  const removeCharacterFor = useCallback((mode: SrsMode, character: string) => {
    const prevState = mode === 'reading' ? readingRef.current : writingRef.current;
    const nextState = removeCharacter(prevState, character);
    if (mode === 'reading') commitReading(nextState);
    else commitWriting(nextState);
  }, [commitReading, commitWriting]);

  const readingLevelFor = useCallback(
    (character: string) => getCharacterLevel(readingState, character),
    [readingState],
  );
  const writingLevelFor = useCallback(
    (character: string) => getCharacterLevel(writingState, character),
    [writingState],
  );

  const readingL2Plus = useMemo(() => level2PlusCount(readingState), [readingState]);
  const writingL2Plus = useMemo(() => level2PlusCount(writingState), [writingState]);

  // Keep today's daily count in sync with the cumulative L2+ total so the chart
  // shows a meaningful "today" bar even before any new graduation occurs (it
  // also covers the first session where the counter starts from 0).
  useEffect(() => {
    if (!isLoaded) return;
    const today = getTodayKey();
    setDailyReading((prev) => {
      if ((prev[today] ?? 0) >= readingL2Plus) return prev;
      const next = { ...prev, [today]: readingL2Plus };
      persistDaily('reading', next);
      return next;
    });
  }, [isLoaded, readingL2Plus, persistDaily]);
  useEffect(() => {
    if (!isLoaded) return;
    const today = getTodayKey();
    setDailyWriting((prev) => {
      if ((prev[today] ?? 0) >= writingL2Plus) return prev;
      const next = { ...prev, [today]: writingL2Plus };
      persistDaily('writing', next);
      return next;
    });
  }, [isLoaded, writingL2Plus, persistDaily]);

  const value: SpacedRepetitionContextValue = {
    isLoaded,
    readingState,
    writingState,
    candidates,
    refreshCandidates,
    pickNextFor,
    recordReviewFor,
    removeCharacterFor,
    readingLevelFor,
    writingLevelFor,
    readingLevel2PlusCount: readingL2Plus,
    writingLevel2PlusCount: writingL2Plus,
    dailyReading,
    dailyWriting,
  };

  return React.createElement(SpacedRepetitionContext.Provider, { value }, children);
}

export function useSpacedRepetition(): SpacedRepetitionContextValue {
  const ctx = useContext(SpacedRepetitionContext);
  if (!ctx) throw new Error('useSpacedRepetition must be used within a SpacedRepetitionProvider');
  return ctx;
}
