import AsyncStorage from '@react-native-async-storage/async-storage';
import { stories } from '@/data/storyIndex';

const CHINESE_MIGRATION_KEY = '@zhongguo/chineseKeyMigrated';
const SEEN_KEY = '@zhongguo/seenWords';
const LEARNED_KEY = '@zhongguo/learnedWords';
const DICT_PREFIX = '@zhongguo/dictionary/';

let migrationPromise: Promise<void> | null = null;

/**
 * One-shot migration from pinyin-keyed storage to chinese-keyed storage.
 * Converts seen/learned word sets and dictionary entries so they are keyed
 * by the chinese character(s) rather than normalizedPinyin, disambiguating
 * homonyms. Safe to call many times — the actual work runs at most once.
 */
export function runChineseKeyMigration(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = performChineseKeyMigration();
  }
  return migrationPromise;
}

async function performChineseKeyMigration(): Promise<void> {
  try {
    const done = await AsyncStorage.getItem(CHINESE_MIGRATION_KEY);
    if (done === 'true') return;

    const allKeys = await AsyncStorage.getAllKeys();
    const dictKeys = allKeys.filter((k) => k.startsWith(DICT_PREFIX));
    const dictPairs = dictKeys.length > 0 ? await AsyncStorage.multiGet(dictKeys) : [];

    // Count chinese-character occurrences per pinyin so we can pick the most common.
    const pinyinChineseCounts = new Map<string, Map<string, number>>();
    const bump = (pinyin: string, chinese: string, count: number) => {
      if (!pinyin || !chinese) return;
      let m = pinyinChineseCounts.get(pinyin);
      if (!m) {
        m = new Map();
        pinyinChineseCounts.set(pinyin, m);
      }
      m.set(chinese, (m.get(chinese) ?? 0) + count);
    };

    // Primary signal: the user's own indexed sentences (via the stored dictionary).
    for (const [key, value] of dictPairs) {
      if (!value) continue;
      const pinyin = key.substring(DICT_PREFIX.length);
      let entry: Record<string, number[]>;
      try {
        entry = JSON.parse(value);
      } catch {
        continue;
      }
      for (const [storyId, indices] of Object.entries(entry)) {
        const story = stories.find((s) => s.id === storyId);
        if (!story) continue;
        for (const si of indices) {
          const sentence = story.sentences[si];
          if (!sentence) continue;
          for (const w of sentence.words) {
            if (w.normalizedPinyin === pinyin && w.chinese) {
              bump(pinyin, w.chinese, 1);
            }
          }
        }
      }
    }

    // Fallback: for any pinyin missing above (e.g. seen in an unfinished story
    // and never indexed), scan all stories for a candidate character.
    for (const story of stories) {
      for (const sentence of story.sentences) {
        for (const w of sentence.words) {
          if (!w.normalizedPinyin || !w.chinese) continue;
          if (!pinyinChineseCounts.has(w.normalizedPinyin)) {
            bump(w.normalizedPinyin, w.chinese, 1);
          }
        }
      }
    }

    const pickBest = (pinyin: string): string | null => {
      const counts = pinyinChineseCounts.get(pinyin);
      if (!counts) return null;
      let best: string | null = null;
      let bestCount = -1;
      for (const [chinese, count] of counts) {
        if (count > bestCount) {
          best = chinese;
          bestCount = count;
        }
      }
      return best;
    };

    // Rebuild the dictionary under chinese keys. If two pinyins collapse to the
    // same character (rare but possible for fallback entries), merge them.
    const newDict = new Map<string, Record<string, number[]>>();
    for (const [key, value] of dictPairs) {
      if (!value) continue;
      const pinyin = key.substring(DICT_PREFIX.length);
      const chinese = pickBest(pinyin);
      if (!chinese) continue;
      let entry: Record<string, number[]>;
      try {
        entry = JSON.parse(value);
      } catch {
        continue;
      }
      const existing = newDict.get(chinese);
      if (existing) {
        for (const [storyId, indices] of Object.entries(entry)) {
          if (!existing[storyId]) existing[storyId] = [];
          for (const idx of indices) {
            if (!existing[storyId].includes(idx)) existing[storyId].push(idx);
          }
        }
      } else {
        newDict.set(chinese, entry);
      }
    }

    if (dictKeys.length > 0) {
      await AsyncStorage.multiRemove(dictKeys);
    }
    if (newDict.size > 0) {
      const newPairs: [string, string][] = [];
      for (const [chinese, entry] of newDict) {
        newPairs.push([DICT_PREFIX + chinese, JSON.stringify(entry)]);
      }
      await AsyncStorage.multiSet(newPairs);
    }

    const [seenJson, learnedJson] = await Promise.all([
      AsyncStorage.getItem(SEEN_KEY),
      AsyncStorage.getItem(LEARNED_KEY),
    ]);

    const convert = (arr: string[]): string[] => {
      const out = new Set<string>();
      for (const pinyin of arr) {
        const chinese = pickBest(pinyin);
        if (chinese) out.add(chinese);
      }
      return [...out];
    };

    if (seenJson) {
      const seen = JSON.parse(seenJson) as string[];
      await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(convert(seen)));
    }
    if (learnedJson) {
      const learned = JSON.parse(learnedJson) as string[];
      await AsyncStorage.setItem(LEARNED_KEY, JSON.stringify(convert(learned)));
    }

    await AsyncStorage.setItem(CHINESE_MIGRATION_KEY, 'true');
  } catch (e) {
    console.error('Chinese-key migration failed', e);
  }
}
