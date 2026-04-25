import { Book, ChapterSummary } from "@/types/book";
import { Story } from "@/types/story";
import {
  callWithParseRetry,
  GenerationProgress,
  makeStoryId,
  runSkeletonRequest,
  STORY_MODEL,
  tokenizeSkeleton,
} from "./generateStory";

const STORYBOARD_MAX_ATTEMPTS = 2;

/**
 * Progress for the "start a book" flow:
 *  - storyboard:  outlining the chapter list
 *  - chapter:     writing chapter prose (Sonnet)
 *  - tokenize:    tokenizing chapter sentences
 */
export interface BookProgress {
  phase: "storyboard" | "chapter" | "tokenize";
  /** For "tokenize", which sentence index just finished. */
  current?: number;
  /** For "tokenize", how many total sentences in the chapter. */
  total?: number;
  /** 1-based chapter number being written, populated for chapter/tokenize phases. */
  chapterNumber?: number;
}

const STORYBOARD_SYSTEM = `You are a Chinese language teacher planning a multi-chapter story for HSK 1-3 learners.
You respond in a strict plain-text format — never JSON, never markdown, never commentary.`;

function storyboardUserPrompt(
  description: string,
  chapterCount: number,
): string {
  return `Plan a multi-chapter Chinese story with exactly ${chapterCount} chapters based on this description:

"""
${description}
"""

Requirements:
- The full story should have a clear arc: setup, rising action, climax, resolution.
- Each chapter must advance the plot meaningfully and end on a moment that pulls the reader into the next.
- Each chapter will later be written in HSK 1-3 vocabulary, so plan content the learner can follow.
- Keep recurring characters and settings consistent across chapters.

OUTPUT FORMAT — follow EXACTLY, no deviation, no markdown, no commentary:

Line 1: Title: <pinyin book title with tone marks>
Line 2: Translation: <English book title>
Line 3: (blank)

Then, for each chapter, exactly three labeled lines followed by a blank line:
- Chapter <N>: <pinyin chapter title with tone marks>
- Translation: <English chapter title>
- Summary: <2-4 sentences in English describing what happens in this chapter>
- (blank line)

Number chapters from 1 to ${chapterCount} in order. Do not include any other lines.

Example (format only — do not copy the content):

Title: Xiǎo Māo de Mào Xiǎn
Translation: The Adventures of Little Cat

Chapter 1: Lí Jiā
Translation: Leaving Home
Summary: Little Cat lives in a quiet forest with her mother. One day she decides to explore the world beyond the trees. She packs a small bag and sets out at dawn.

Chapter 2: Sēn Lín de Péng Yǒu
Translation: Friends in the Forest
Summary: Little Cat meets a curious squirrel and a wise old owl. They warn her about the river ahead and offer to guide her partway. By nightfall the three are travelling together.`;
}

interface ParsedStoryboard {
  title: string;
  titleTranslation: string;
  chapters: ChapterSummary[];
}

function parseStoryboard(
  raw: string,
  expectedChapterCount: number,
): ParsedStoryboard {
  const lines = raw.split(/\r?\n/).map((l) => l.trim());
  let title = "";
  let titleTranslation = "";
  const chapters: ChapterSummary[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!title && /^title\s*[:：]/i.test(line)) {
      title = line.replace(/^title\s*[:：]\s*/i, "").trim();
      i++;
      continue;
    }
    if (!titleTranslation && /^translation\s*[:：]/i.test(line)) {
      titleTranslation = line.replace(/^translation\s*[:：]\s*/i, "").trim();
      i++;
      continue;
    }
    if (/^chapter\s+\d+\s*[:：]/i.test(line)) break;
    i++;
  }

  if (!title) throw new Error('Storyboard is missing the "Title:" line');
  if (!titleTranslation)
    throw new Error('Storyboard is missing the "Translation:" line');

  while (i < lines.length) {
    const line = lines[i];
    if (!line) {
      i++;
      continue;
    }
    const chapterMatch = /^chapter\s+(\d+)\s*[:：]\s*(.*)$/i.exec(line);
    if (!chapterMatch) {
      i++;
      continue;
    }
    const chapterIndex = chapters.length + 1;
    const declaredNumber = parseInt(chapterMatch[1], 10);
    if (declaredNumber !== chapterIndex) {
      throw new Error(
        `Expected "Chapter ${chapterIndex}:" but got "Chapter ${declaredNumber}:"`,
      );
    }
    const pinyinTitle = chapterMatch[2].trim();
    if (!pinyinTitle) {
      throw new Error(`Chapter ${chapterIndex} is missing its pinyin title`);
    }

    i++;
    while (i < lines.length && !lines[i]) i++;
    if (i >= lines.length || !/^translation\s*[:：]/i.test(lines[i])) {
      throw new Error(
        `Chapter ${chapterIndex} is missing its "Translation:" line`,
      );
    }
    const englishTitle = lines[i]
      .replace(/^translation\s*[:：]\s*/i, "")
      .trim();
    if (!englishTitle) {
      throw new Error(
        `Chapter ${chapterIndex} is missing its English title`,
      );
    }

    i++;
    while (i < lines.length && !lines[i]) i++;
    if (i >= lines.length || !/^summary\s*[:：]/i.test(lines[i])) {
      throw new Error(
        `Chapter ${chapterIndex} is missing its "Summary:" line`,
      );
    }
    let summary = lines[i].replace(/^summary\s*[:：]\s*/i, "").trim();
    i++;
    while (i < lines.length) {
      const next = lines[i];
      if (!next) {
        i++;
        continue;
      }
      if (/^chapter\s+\d+\s*[:：]/i.test(next)) break;
      summary += (summary ? " " : "") + next;
      i++;
    }
    if (!summary) {
      throw new Error(`Chapter ${chapterIndex} has an empty summary`);
    }

    chapters.push({
      title: pinyinTitle,
      titleTranslation: englishTitle,
      summary,
    });
  }

  if (chapters.length !== expectedChapterCount) {
    throw new Error(
      `Expected exactly ${expectedChapterCount} chapters, got ${chapters.length}`,
    );
  }

  return { title, titleTranslation, chapters };
}

function makeBookId(title: string): string {
  return makeStoryId(title, "userbook");
}

/**
 * Phase 1 of "start a book": ask Sonnet to outline the book chapter-by-chapter.
 * The returned Book has an empty `chapterStoryIds` — the caller writes chapter 1
 * separately via `generateChapter`.
 */
export async function generateStoryboard(
  description: string,
  chapterCount: number,
  sentencesPerChapter: number,
  apiKey: string,
): Promise<Book> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error("Set your Claude API key in Settings to create books.");
  }
  const trimmedDesc = description.trim();
  if (!trimmedDesc) {
    throw new Error("Please provide a description of the book.");
  }
  if (
    !Number.isFinite(chapterCount) ||
    chapterCount < 5 ||
    chapterCount > 30
  ) {
    throw new Error("Chapter count must be between 5 and 30.");
  }
  if (
    !Number.isFinite(sentencesPerChapter) ||
    sentencesPerChapter < 50 ||
    sentencesPerChapter > 500
  ) {
    throw new Error("Sentences per chapter must be between 50 and 500.");
  }

  const rounded = Math.round(chapterCount);
  const parsed = await callWithParseRetry({
    apiKey: trimmedKey,
    model: STORY_MODEL,
    system: [{ type: "text", text: STORYBOARD_SYSTEM }],
    initialMessages: [
      { role: "user", content: storyboardUserPrompt(trimmedDesc, rounded) },
    ],
    maxTokens: 4096,
    maxAttempts: STORYBOARD_MAX_ATTEMPTS,
    parse: (raw) => parseStoryboard(raw, rounded),
    retryHint: `Output exactly ${rounded} chapters, numbered 1 through ${rounded}, in the labeled plain-text format.`,
  });

  return {
    id: makeBookId(parsed.titleTranslation || parsed.title),
    title: parsed.title,
    titleTranslation: parsed.titleTranslation,
    description: trimmedDesc,
    chapters: parsed.chapters,
    chapterStoryIds: [],
    sentencesPerChapter: Math.round(sentencesPerChapter),
  };
}

function formatStoryboard(book: Book): string {
  const lines: string[] = [];
  lines.push(`Title: ${book.title}`);
  lines.push(`Translation: ${book.titleTranslation}`);
  lines.push("");
  book.chapters.forEach((c, idx) => {
    lines.push(`Chapter ${idx + 1}: ${c.title}`);
    lines.push(`Translation: ${c.titleTranslation}`);
    lines.push(`Summary: ${c.summary}`);
    lines.push("");
  });
  return lines.join("\n").trimEnd();
}

function formatPreviousChapter(prev: Story, chapterNumber: number): string {
  const lines: string[] = [];
  lines.push(
    `Here is the full text of Chapter ${chapterNumber} ("${prev.title}" / ${prev.titleTranslation}):`,
  );
  lines.push("");
  for (const s of prev.sentences) {
    lines.push(s.chineseText);
    lines.push(s.englishTranslation);
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

function chapterUserPrompt(
  book: Book,
  chapterIndex: number,
  prev: Story | undefined,
  sentenceCount: number,
): string {
  const chapter = book.chapters[chapterIndex];
  const chapterNumber = chapterIndex + 1;
  const sections: string[] = [];

  sections.push(
    `You are writing Chapter ${chapterNumber} of ${book.chapters.length} for the multi-chapter Chinese story "${book.title}" (${book.titleTranslation}).`,
  );
  sections.push("Full storyboard:\n\n" + formatStoryboard(book));

  if (prev) {
    sections.push(formatPreviousChapter(prev, chapterNumber - 1));
  }

  sections.push(
    `Now write Chapter ${chapterNumber} in full. The chapter title MUST be:
Title: ${chapter.title}
Translation: ${chapter.titleTranslation}

The chapter is summarized as:
${chapter.summary}

Requirements:
- Write approximately ${sentenceCount} sentences in this chapter.
- HSK 1-3 level vocabulary and grammar.
- Each sentence: 5-12 words, simple structure.
- Reuse core vocabulary so learners see words multiple times.
- Maintain narrative continuity with the storyboard${prev ? " and the previous chapter" : ""}; do not contradict earlier events.
- Natural-sounding Chinese, not word-for-word translation from English.
- Use Chinese full-width punctuation (，。！？) in the Chinese text.

OUTPUT FORMAT — follow EXACTLY, with no deviation, no markdown, no commentary:

Line 1: Title: ${chapter.title}
Line 2: Translation: ${chapter.titleTranslation}
Line 3: (blank)

Then, for each sentence, two consecutive lines:
- The Chinese sentence.
- The English translation.

Separate sentence pairs with a single blank line. Do not number sentences. Do not add any other lines.`,
  );

  return sections.join("\n\n");
}

/**
 * Generate the chapter at `chapterIndex` (0-based) for `book`. Returns the
 * Story to be persisted; caller is responsible for adding it to the user
 * stories store and updating the book's chapterStoryIds.
 */
export async function generateChapter(
  book: Book,
  chapterIndex: number,
  prevChapterStory: Story | undefined,
  apiKey: string,
  onProgress?: (p: BookProgress) => void,
): Promise<Story> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error("Set your Claude API key in Settings to write chapters.");
  }
  if (chapterIndex < 0 || chapterIndex >= book.chapters.length) {
    throw new Error(
      `Chapter index ${chapterIndex} is out of range (book has ${book.chapters.length} chapters).`,
    );
  }
  if (chapterIndex > 0 && !prevChapterStory) {
    throw new Error(
      `Cannot write Chapter ${chapterIndex + 1} without the previous chapter for context.`,
    );
  }
  const chapterNumber = chapterIndex + 1;
  const chapter = book.chapters[chapterIndex];
  const sentenceCount = book.sentencesPerChapter;

  onProgress?.({ phase: "chapter", chapterNumber });

  const skeleton = await runSkeletonRequest(
    trimmedKey,
    `You are a Chinese language teacher writing chapters of a multi-chapter story for HSK 1-3 learners.
You respond in a strict plain-text format — never JSON, never markdown, never commentary.`,
    chapterUserPrompt(book, chapterIndex, prevChapterStory, sentenceCount),
    2,
    16384,
  );

  const sentences = await tokenizeSkeleton(
    skeleton,
    trimmedKey,
    (p: GenerationProgress) => {
      if (p.phase === "tokenize") {
        onProgress?.({
          phase: "tokenize",
          current: p.current,
          total: p.total,
          chapterNumber,
        });
      }
    },
  );

  return {
    id: makeStoryId(
      `${book.titleTranslation || book.title}-ch${chapterNumber}-${chapter.titleTranslation || chapter.title}`,
      "userbook",
    ),
    title: skeleton.title,
    titleTranslation: `${book.titleTranslation} — Ch. ${chapterNumber}: ${chapter.titleTranslation}`,
    sentences,
  };
}
