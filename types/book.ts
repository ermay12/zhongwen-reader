export interface ChapterSummary {
  /** Pinyin chapter title with tone marks */
  title: string;
  /** English chapter title */
  titleTranslation: string;
  /** A few sentences in English describing what happens in this chapter */
  summary: string;
}

export interface Book {
  id: string;
  /** Pinyin book title with tone marks */
  title: string;
  /** English book title */
  titleTranslation: string;
  /** The user's original free-form description that seeded the book */
  description: string;
  /** Storyboard: one entry per planned chapter */
  chapters: ChapterSummary[];
  /** Story IDs in chapter order; length = number of chapters written so far */
  chapterStoryIds: string[];
  /** Sentence count to target when writing each chapter */
  sentencesPerChapter: number;
}
