export type WordStatus =
  | 'new'
  | 'seen'
  | 'learned'
  | 'writing-guided'
  | 'writing-unguided'
  | 'char-only'
  | 'mastered';

export type AdvancedStage = Exclude<WordStatus, 'new' | 'seen' | 'learned'>;

export const STAGE_ORDER: WordStatus[] = [
  'new',
  'seen',
  'learned',
  'writing-guided',
  'writing-unguided',
  'char-only',
  'mastered',
];

export function nextStage(s: WordStatus): WordStatus | null {
  const i = STAGE_ORDER.indexOf(s);
  if (i < 0 || i === STAGE_ORDER.length - 1) return null;
  return STAGE_ORDER[i + 1];
}

export function prevStage(s: WordStatus): WordStatus | null {
  const i = STAGE_ORDER.indexOf(s);
  if (i <= 0) return null;
  return STAGE_ORDER[i - 1];
}
