import { SrsCandidate, SrsLevel, SrsState } from '@/types/spacedRepetition';

// Tuning constants. Tweak here to iterate on the SRS feel.
//
// LEVEL_WEIGHT: relative pick frequency. With these values, level-1 chars come
// up ~10x more than level-3 chars in active rotation. Level-3 still surfaces
// occasionally so retention is tested.
//
// ACTIVE_POOL_TARGET: ceiling on the number of (level-1 + level-2) characters
// in rotation. Once reached, no new characters are introduced until the user
// graduates one to level 3 (mastered), freeing a slot.
//
// INTRODUCE_EVERY: minimum picks between consecutive new-character introductions
// while the pool is below ACTIVE_POOL_TARGET. Gives the system a "start slow,
// add more as you progress" cadence.
export const SRS_TUNING = {
  LEVEL_WEIGHT: { 1: 10, 2: 4, 3: 1 } as Record<SrsLevel, number>,
  ACTIVE_POOL_TARGET: 8,
  INTRODUCE_EVERY: 4,
};

export function emptySrsState(): SrsState {
  return {
    characters: {},
    meta: {},
    counter: 0,
    picksSinceNew: 0,
    lastPicked: null,
  };
}

function activePoolSize(state: SrsState): number {
  let n = 0;
  for (const ch in state.characters) {
    if (state.characters[ch].level !== 3) n++;
  }
  return n;
}

export function getCharacterLevel(state: SrsState, character: string): SrsLevel | undefined {
  return state.characters[character]?.level;
}

export function characterCounts(state: SrsState): Record<SrsLevel, number> {
  const counts: Record<SrsLevel, number> = { 1: 0, 2: 0, 3: 0 };
  for (const ch in state.characters) {
    counts[state.characters[ch].level]++;
  }
  return counts;
}

export interface PickResult {
  state: SrsState;
  character: string;
  pinyin: string;
  english: string;
  isNew: boolean;
}

/**
 * Pick the next character to review. Returns the updated state plus the chosen
 * character; `null` if there's nothing to practice (no existing chars and no
 * candidates).
 *
 * Introduction rule:
 *   - new chars are added at level 1
 *   - only when activePoolSize(state) < ACTIVE_POOL_TARGET
 *   - first character bypasses INTRODUCE_EVERY (so the user gets started)
 *   - subsequent introductions are gated by INTRODUCE_EVERY picks
 *
 * Selection rule (for existing chars):
 *   - weighted random pick by SRS_TUNING.LEVEL_WEIGHT
 *   - last-picked char is excluded if there are >=2 known chars (no immediate repeats)
 */
export function pickNext(state: SrsState, candidates: SrsCandidate[]): PickResult | null {
  const known = state.characters;
  const knownKeys = Object.keys(known);
  const fresh = candidates.filter((c) => !(c.character in known));

  const empty = knownKeys.length === 0;
  const active = activePoolSize(state);
  const canIntroduce = fresh.length > 0 && active < SRS_TUNING.ACTIVE_POOL_TARGET;
  // Always backfill when there's no active char left to study (first pick, or
  // every active char graduated to level 3); otherwise gate by INTRODUCE_EVERY
  // so the pool grows steadily rather than flooding all at once.
  const shouldIntroduce =
    canIntroduce && (empty || active === 0 || state.picksSinceNew >= SRS_TUNING.INTRODUCE_EVERY);

  if (shouldIntroduce) {
    const next = fresh[0];
    const newState: SrsState = {
      characters: { ...state.characters, [next.character]: { level: 1 } },
      meta: {
        ...state.meta,
        [next.character]: { pinyin: next.pinyin, english: next.english },
      },
      counter: state.counter + 1,
      picksSinceNew: 0,
      lastPicked: next.character,
    };
    return {
      state: newState,
      character: next.character,
      pinyin: next.pinyin,
      english: next.english,
      isNew: true,
    };
  }

  if (empty) return null;

  // Weighted random pick. Exclude lastPicked if we have alternatives.
  const eligible = knownKeys.filter(
    (k) => knownKeys.length === 1 || k !== state.lastPicked,
  );
  let totalWeight = 0;
  for (const k of eligible) totalWeight += SRS_TUNING.LEVEL_WEIGHT[known[k].level];
  let r = Math.random() * totalWeight;
  let chosen = eligible[0];
  for (const k of eligible) {
    r -= SRS_TUNING.LEVEL_WEIGHT[known[k].level];
    if (r <= 0) {
      chosen = k;
      break;
    }
  }

  const meta = state.meta[chosen] ?? { pinyin: '', english: '' };
  const newState: SrsState = {
    ...state,
    counter: state.counter + 1,
    picksSinceNew: state.picksSinceNew + 1,
    lastPicked: chosen,
  };
  return {
    state: newState,
    character: chosen,
    pinyin: meta.pinyin,
    english: meta.english,
    isNew: false,
  };
}

export function recordReview(
  state: SrsState,
  character: string,
  level: SrsLevel,
): SrsState {
  return {
    ...state,
    characters: {
      ...state.characters,
      [character]: { level },
    },
  };
}

const TONE_MAP: Record<string, string> = {
  ā: 'a1', á: 'a2', ǎ: 'a3', à: 'a4',
  ē: 'e1', é: 'e2', ě: 'e3', è: 'e4',
  ī: 'i1', í: 'i2', ǐ: 'i3', ì: 'i4',
  ō: 'o1', ó: 'o2', ǒ: 'o3', ò: 'o4',
  ū: 'u1', ú: 'u2', ǔ: 'u3', ù: 'u4',
  ǖ: 'ü1', ǘ: 'ü2', ǚ: 'ü3', ǜ: 'ü4',
};

/**
 * Convert tonal pinyin like "nǐ" to numbered form like "ni3", lowercased.
 * Falls back to the original char if no tone match. Multiple syllables are
 * processed independently — each syllable gets its own trailing digit.
 */
export function toneToNumbers(input: string): string {
  const lower = input.toLowerCase();
  // Split on whitespace; each chunk is a syllable.
  const parts = lower.split(/\s+/).filter(Boolean);
  return parts
    .map((syllable) => {
      let digit = '';
      let body = '';
      for (const ch of syllable) {
        const mapped = TONE_MAP[ch];
        if (mapped) {
          body += mapped[0];
          digit = mapped[1];
        } else {
          body += ch;
        }
      }
      // No tonal mark = neutral tone; either leave bare or append 5. Most
      // learners type bare for neutral, so we leave it bare here and accept
      // either form on input via normalizePinyinForCompare.
      return body + digit;
    })
    .join('');
}

/**
 * Normalize a pinyin string for comparison. Accepts either accented form
 * ("nǐ hǎo") or numbered form ("ni3 hao3"), and produces a canonical numbered
 * string with no whitespace. Neutral tones may appear with or without "5";
 * we strip trailing "5" so "ma" and "ma5" compare equal.
 */
export function normalizePinyinForCompare(input: string): string {
  // 'v' is a common keyboard shorthand for 'ü' in pinyin input methods.
  const vNormalized = input.replace(/v/gi, 'ü');
  const numbered = toneToNumbers(vNormalized);
  const collapsed = numbered.replace(/\s+/g, '');
  // Treat neutral tone (no mark) and "5" interchangeably so "ma" matches "ma5".
  return collapsed.replace(/5(?=[a-zü]|$)/g, '');
}

export function pinyinMatches(input: string, target: string): boolean {
  if (!input.trim() || !target.trim()) return false;
  return normalizePinyinForCompare(input) === normalizePinyinForCompare(target);
}
