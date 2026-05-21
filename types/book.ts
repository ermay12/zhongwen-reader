export interface ChapterSummary {
  /** Pinyin chapter title with tone marks */
  title: string;
  /** English chapter title */
  titleTranslation: string;
  /** A few sentences in English describing what happens in this chapter */
  summary: string;
}

export interface BookCharacter {
  /** Pinyin name with tone marks (or a short English label if unnamed) */
  name: string;
  /** Short English role / relationship (e.g. "protagonist", "her younger brother") */
  role: string;
  /** One-sentence English arc: where they start, where they end, what drives them */
  arc: string;
}

export interface Book {
  id: string;
  /** Pinyin book title with tone marks */
  title: string;
  /** English book title */
  titleTranslation: string;
  /** The user's original free-form description that seeded the book */
  description: string;
  /** Central conflict / dramatic question (1-2 sentences, English). Optional on books created before this field existed. */
  premise?: string;
  /** Main characters and their arcs. Optional on books created before this field existed. */
  characters?: BookCharacter[];
  /** Short comma-separated themes (English). Optional on books created before this field existed. */
  themes?: string;
  /** Storyboard: one entry per planned chapter */
  chapters: ChapterSummary[];
  /** Story IDs in chapter order; length = number of chapters written so far */
  chapterStoryIds: string[];
  /** Sentence count to target when writing each chapter */
  sentencesPerChapter: number;
}
