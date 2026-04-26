import { Book } from '@/types/book';
import { Story } from '@/types/story';

export type Rank = 0 | 1 | 2; // 0=in-progress, 1=not-started, 2=completed

export type StoryStatus = {
  rank: Rank;
  started: boolean;
  completed: boolean;
};

export type BookStatus = {
  rank: Rank;
  started: boolean;
  completed: boolean;
  readingChapter: number | null;
  chaptersCompleted: number;
};

type ProgressFns = {
  hasProgress: (id: string) => boolean;
  getProgress: (id: string) => number;
};

export function getStoryStatus(story: Story, p: ProgressFns): StoryStatus {
  const started = p.hasProgress(story.id);
  const completed = started && p.getProgress(story.id) >= story.sentences.length - 1;
  const rank: Rank = completed ? 2 : started ? 0 : 1;
  return { rank, started, completed };
}

export function getBookStatus(
  book: Book,
  getStoryById: (id: string) => Story | undefined,
  p: ProgressFns,
): BookStatus {
  let chaptersCompleted = 0;
  let readingChapter: number | null = null;
  let started = false;

  for (let i = 0; i < book.chapterStoryIds.length; i++) {
    const story = getStoryById(book.chapterStoryIds[i]);
    if (!story) continue;
    if (p.hasProgress(story.id)) {
      started = true;
      const progress = p.getProgress(story.id);
      if (progress >= story.sentences.length - 1) {
        chaptersCompleted++;
      } else if (readingChapter === null) {
        readingChapter = i + 1;
      }
    }
  }

  let completed = false;
  if (book.chapterStoryIds.length === book.chapters.length && book.chapters.length > 0) {
    const lastStory = getStoryById(book.chapterStoryIds[book.chapterStoryIds.length - 1]);
    if (lastStory && p.getProgress(lastStory.id) >= lastStory.sentences.length - 1) {
      completed = true;
    }
  }

  const rank: Rank = completed ? 2 : started ? 0 : 1;
  return { rank, started, completed, readingChapter, chaptersCompleted };
}

export type HomeStoryEntry = {
  kind: 'story';
  key: string;
  story: Story;
  status: StoryStatus;
};

export type HomeBookEntry = {
  kind: 'book';
  key: string;
  book: Book;
  status: BookStatus;
};

export type HomeEntry = HomeStoryEntry | HomeBookEntry;

export type HomeSectionKey = 'continue' | 'books' | 'user-stories' | 'beginner';

export type HomeSection = {
  key: HomeSectionKey;
  title: string;
  data: HomeEntry[];
};

const SECTION_TITLES: Record<HomeSectionKey, string> = {
  continue: 'Continue Reading',
  books: 'User Generated Books',
  'user-stories': 'User Generated Stories',
  beginner: 'Beginner Stories',
};

const sortByRank = <T extends { status: { rank: Rank } }>(items: T[]): T[] =>
  [...items].sort((a, b) => a.status.rank - b.status.rank);

const entryId = (e: HomeEntry): string =>
  e.kind === 'book' ? `book:${e.book.id}` : `story:${e.story.id}`;

const withSectionKey = (section: HomeSectionKey, entries: HomeEntry[]): HomeEntry[] =>
  entries.map((e) => ({ ...e, key: `${section}:${entryId(e)}` }) as HomeEntry);

export function buildHomeSections(input: {
  userBooks: Book[];
  userStories: Story[];
  staticStories: Story[];
  hasProgress: (id: string) => boolean;
  getProgress: (id: string) => number;
  getStoryById: (id: string) => Story | undefined;
}): HomeSection[] {
  const { userBooks, userStories, staticStories, getStoryById } = input;
  const p: ProgressFns = { hasProgress: input.hasProgress, getProgress: input.getProgress };

  // Chapter stories shouldn't appear standalone — they're consolidated under their book.
  const inBookStoryIds = new Set<string>();
  for (const book of userBooks) {
    for (const sid of book.chapterStoryIds) inBookStoryIds.add(sid);
  }

  const bookEntries: HomeBookEntry[] = userBooks.map((book) => ({
    kind: 'book',
    key: '',
    book,
    status: getBookStatus(book, getStoryById, p),
  }));

  const userStoryEntries: HomeStoryEntry[] = userStories
    .filter((s) => !inBookStoryIds.has(s.id))
    .map((story) => ({
      kind: 'story',
      key: '',
      story,
      status: getStoryStatus(story, p),
    }));

  const staticStoryEntries: HomeStoryEntry[] = staticStories.map((story) => ({
    kind: 'story',
    key: '',
    story,
    status: getStoryStatus(story, p),
  }));

  const continueReading: HomeEntry[] = sortByRank([
    ...bookEntries.filter((e) => e.status.rank === 0),
    ...userStoryEntries.filter((e) => e.status.rank === 0),
    ...staticStoryEntries.filter((e) => e.status.rank === 0),
  ]);

  const sections: HomeSection[] = [];
  const push = (key: HomeSectionKey, data: HomeEntry[]) => {
    if (data.length === 0) return;
    sections.push({ key, title: SECTION_TITLES[key], data: withSectionKey(key, data) });
  };

  push('continue', continueReading);
  push('books', sortByRank(bookEntries));
  push('user-stories', sortByRank(userStoryEntries));
  push('beginner', sortByRank(staticStoryEntries));

  return sections;
}
