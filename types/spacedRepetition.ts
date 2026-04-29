export type SrsLevel = 1 | 2 | 3;
export type SrsMode = 'reading' | 'writing';

export interface SrsCharacterState {
  level: SrsLevel;
}

export interface SrsCharacterMeta {
  pinyin: string;
  english: string;
}

export interface SrsState {
  characters: Record<string, SrsCharacterState>;
  meta: Record<string, SrsCharacterMeta>;
  counter: number;
  picksSinceNew: number;
  lastPicked: string | null;
}

export interface SrsCandidate {
  character: string;
  pinyin: string;
  english: string;
  frequency: number;
}

export const SRS_LEVEL_LABEL: Record<SrsLevel, string> = {
  1: "Don't know well",
  2: 'Know it OK',
  3: 'Mastered',
};
