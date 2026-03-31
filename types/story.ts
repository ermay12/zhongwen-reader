export interface Word {
  /** Display form with punctuation/spaces as shown to user */
  displayPinyin: string;
  /** Normalized: lowercase, no punctuation/spaces */
  normalizedPinyin: string;
  /** English meaning in context of the sentence */
  english: string;
  /** Chinese characters for TTS */
  chinese: string;
}

export interface Sentence {
  words: Word[];
  englishTranslation: string;
  /** Chinese characters for the full sentence, used for TTS */
  chineseText: string;
}

export interface Story {
  id: string;
  title: string;
  titleTranslation: string;
  sentences: Sentence[];
}
