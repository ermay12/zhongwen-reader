import { SrsCandidate, SrsLevel, SrsState } from "@/types/spacedRepetition";

// Tuning constants. Tweak here to iterate on the SRS feel.
//
// LEVEL_WEIGHT: relative pick frequency. With these values, level-1 chars come
// up ~10x more than level-3 chars in active rotation. Level-3 still surfaces
// occasionally so retention is tested.
//
// LEVEL_1_TARGET: keep introducing new characters until this many are at
// level 1. As soon as a level-1 char graduates, the next pick backfills.
//
// ACTIVE_POOL_CAP: hard ceiling on (level-1 + level-2). Even if level 1 is
// below LEVEL_1_TARGET, no new characters are introduced once the active
// pool exceeds this — keeps the working set bounded as level-2 accumulates.
export const SRS_TUNING = {
  LEVEL_WEIGHT: { 1: 10, 2: 4, 3: 1 } as Record<SrsLevel, number>,
  LEVEL_1_TARGET: 2,
  ACTIVE_POOL_CAP: 19,
};

export function emptySrsState(): SrsState {
  return {
    characters: {},
    meta: {},
    counter: 0,
    lastPicked: null,
    suppressed: {},
  };
}

/**
 * Drop a character from the practice pool and remember that the user doesn't
 * want it back ("Don't study"). Picking a level for it later un-suppresses it.
 */
export function removeCharacter(state: SrsState, character: string): SrsState {
  const { [character]: _droppedChar, ...characters } = state.characters;
  const { [character]: _droppedMeta, ...meta } = state.meta;
  return {
    ...state,
    characters,
    meta,
    suppressed: { ...(state.suppressed ?? {}), [character]: true },
    lastPicked: state.lastPicked === character ? null : state.lastPicked,
  };
}

function levelCounts(state: SrsState): { l1: number; l2: number } {
  let l1 = 0;
  let l2 = 0;
  for (const ch in state.characters) {
    const lvl = state.characters[ch].level;
    if (lvl === 1) l1++;
    else if (lvl === 2) l2++;
  }
  return { l1, l2 };
}

export function getCharacterLevel(
  state: SrsState,
  character: string,
): SrsLevel | undefined {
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
 * Introduction rule (new chars are added at level 1):
 *   - keep level 1 topped up to LEVEL_1_TARGET — whenever the level-1 count
 *     drops below it, the next pick backfills with a new character
 *   - but never if (level 1 + level 2) already exceeds ACTIVE_POOL_CAP, so the
 *     working set stays bounded as chars accumulate at level 2
 *
 * Selection rule (for existing chars):
 *   - weighted random pick by SRS_TUNING.LEVEL_WEIGHT
 *   - last-picked char is excluded if there are >=2 known chars (no immediate repeats)
 */
export function pickNext(
  state: SrsState,
  candidates: SrsCandidate[],
): PickResult | null {
  const known = state.characters;
  const knownKeys = Object.keys(known);
  const suppressed = state.suppressed ?? {};
  const fresh = candidates.filter(
    (c) => !(c.character in known) && !(c.character in suppressed),
  );

  const { l1, l2 } = levelCounts(state);
  const shouldIntroduce =
    fresh.length > 0 &&
    l1 < SRS_TUNING.LEVEL_1_TARGET &&
    l1 + l2 <= SRS_TUNING.ACTIVE_POOL_CAP;

  if (shouldIntroduce) {
    const next = fresh[0];
    const newState: SrsState = {
      // Spread first: this branch used to rebuild the state field-by-field,
      // which silently dropped anything not listed here (e.g. `suppressed`).
      ...state,
      characters: { ...state.characters, [next.character]: { level: 1 } },
      meta: {
        ...state.meta,
        [next.character]: { pinyin: next.pinyin, english: next.english },
      },
      counter: state.counter + 1,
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

  if (knownKeys.length === 0) return null;

  // Weighted random pick. Exclude lastPicked if we have alternatives.
  const eligible = knownKeys.filter(
    (k) => knownKeys.length === 1 || k !== state.lastPicked,
  );
  let totalWeight = 0;
  for (const k of eligible)
    totalWeight += SRS_TUNING.LEVEL_WEIGHT[known[k].level];
  let r = Math.random() * totalWeight;
  let chosen = eligible[0];
  for (const k of eligible) {
    r -= SRS_TUNING.LEVEL_WEIGHT[known[k].level];
    if (r <= 0) {
      chosen = k;
      break;
    }
  }

  const meta = state.meta[chosen] ?? { pinyin: "", english: "" };
  const newState: SrsState = {
    ...state,
    counter: state.counter + 1,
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
  // Choosing a level is an explicit "study this", so it also lifts a previous
  // "Don't study".
  const { [character]: _unsuppressed, ...suppressed } = state.suppressed ?? {};
  return {
    ...state,
    characters: {
      ...state.characters,
      [character]: { level },
    },
    suppressed,
  };
}

const TONE_MAP: Record<string, string> = {
  ā: "a1",
  á: "a2",
  ǎ: "a3",
  à: "a4",
  ē: "e1",
  é: "e2",
  ě: "e3",
  è: "e4",
  ī: "i1",
  í: "i2",
  ǐ: "i3",
  ì: "i4",
  ō: "o1",
  ó: "o2",
  ǒ: "o3",
  ò: "o4",
  ū: "u1",
  ú: "u2",
  ǔ: "u3",
  ù: "u4",
  ǖ: "ü1",
  ǘ: "ü2",
  ǚ: "ü3",
  ǜ: "ü4",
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
      let digit = "";
      let body = "";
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
    .join("");
}

/**
 * Normalize a pinyin string for comparison. Accepts either accented form
 * ("nǐ hǎo") or numbered form ("ni3 hao3"), and produces a canonical numbered
 * string with no whitespace. Neutral tones may appear with or without "5";
 * we strip trailing "5" so "ma" and "ma5" compare equal.
 */
export function normalizePinyinForCompare(input: string): string {
  // 'v' is a common keyboard shorthand for 'ü' in pinyin input methods.
  const vNormalized = input.replace(/v/gi, "ü");
  const numbered = toneToNumbers(vNormalized);
  const collapsed = numbered.replace(/\s+/g, "");
  // Treat neutral tone (no mark) and "5" interchangeably so "ma" matches "ma5".
  return collapsed.replace(/5(?=[a-zü]|$)/g, "");
}

export function pinyinMatches(input: string, target: string): boolean {
  if (!input.trim() || !target.trim()) return false;
  return normalizePinyinForCompare(input) === normalizePinyinForCompare(target);
}
