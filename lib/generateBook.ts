import { Book, BookCharacter, ChapterSummary } from "@/types/book";
import { Story } from "@/types/story";
import {
  callWithParseRetry,
  CHAPTER_TIMEOUT_MS,
  GenerationProgress,
  makeStoryId,
  runSkeletonRequest,
  STORY_MODEL,
  STORY_TIMEOUT_MS,
  WRITING_EFFORT,
  tokenizeSkeleton,
} from "./generateStory";

const STORYBOARD_MAX_ATTEMPTS = 2;

/**
 * Progress for the "start a book" flow:
 *  - storyboard:  outlining the chapter list
 *  - chapter:     writing chapter prose (Opus)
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

const STORYBOARD_SYSTEM = `You are a Chinese language teacher planning a multi-chapter story for Chinese learners.
You respond in a strict plain-text format — never JSON, never markdown, never commentary.`;

function storyboardUserPrompt(
  description: string,
  chapterCount: number,
): string {
  return `Plan a multi-chapter Chinese story with exactly ${chapterCount} chapters based on this description:

"""
${description}
"""

Plan the story's spine BEFORE the chapter list. Keep every element lean — one well-chosen line beats a paragraph of filler.

Story requirements:
- A clear central conflict or dramatic question that drives the whole book.
- 1-5 main characters. Each needs a distinct arc — where they start emotionally/morally, where they end, and what (internal or external) drives the change.
- 1-3 thematic threads the story explores.
- Whole-book arc: setup, rising action, climax, resolution.
- Each chapter must (a) advance the central conflict AND (b) develop at least one character. End on a beat that pulls the reader forward.
- Recurring characters and settings stay consistent across chapters.
- Each chapter will later be written in beginner/intermediate Chinese, so keep concepts the learner can follow.

OUTPUT FORMAT — follow EXACTLY, no deviation, no markdown, no commentary:

Line 1: Title: <pinyin book title with tone marks>
Line 2: Translation: <English book title>
Line 3: (blank)
Line 4: Premise: <1-2 sentences in English on the central conflict / dramatic question>
Line 5: (blank)
Line 6: Characters:

Then, for each main character, exactly one line in this shape (no extra commentary):
- <Pinyin name with tone marks> (<short English role>): <one-sentence English arc — start, end, what drives them>

Then a blank line, then:
Themes: <2-4 short English themes, comma-separated>

Then a blank line.

Then, for each chapter, exactly three labeled lines followed by a blank line:
- Chapter <N>: <pinyin chapter title with tone marks>
- Translation: <English chapter title>
- Summary: <2-4 English sentences. Must cover: what happens, which character grows or struggles, and how the central conflict advances.>
- (blank line)

Number chapters from 1 to ${chapterCount} in order. Do not include any other lines.

Example (format only — do not copy the content):

Title: Xiǎo Māo de Mào Xiǎn
Translation: The Adventures of Little Cat

Premise: A timid kitten leaves home to find her missing brother and learns that real courage means trusting the friends she meets along the way.

Characters:
- Xiǎo Māo (protagonist, a young kitten): Starts homesick and afraid of her own shadow; ends as the one who chooses to lead the rescue, having learned to trust others.
- Sōng Shǔ (a scatter-brained squirrel): A reluctant helper whose loyalty to Xiǎo Māo grows as he risks more for her.
- Lǎo Yīng (a wise old owl): A cautious mentor who must put himself in harm's way when his warnings aren't enough.

Themes: courage, friendship, growing up, trust

Chapter 1: Lí Jiā
Translation: Leaving Home
Summary: Xiǎo Māo discovers her brother is missing and sneaks out at dawn. Her timidity nearly turns her back twice — the central question is planted: can she really do this alone? She crosses the forest edge for the first time in her life.

Chapter 2: Sēn Lín de Péng Yǒu
Translation: Friends in the Forest
Summary: Xiǎo Māo meets Sōng Shǔ and Lǎo Yīng. Lǎo Yīng warns her about the river ahead, but she refuses to turn back — a first flash of resolve. By nightfall the three are travelling together, and the conflict sharpens: the river will demand more than caution.`;
}

interface ParsedStoryboard {
  title: string;
  titleTranslation: string;
  premise: string;
  characters: BookCharacter[];
  themes: string;
  chapters: ChapterSummary[];
}

const LABEL_RE =
  /^(title|translation|premise|characters?|themes?|chapter\s+\d+)\s*[:：]/i;

function parseCharacterBullet(bullet: string): BookCharacter {
  const withRole = /^(.+?)\s*[(（]\s*(.+?)\s*[)）]\s*[:：]\s*(.+)$/.exec(
    bullet,
  );
  if (withRole) {
    return {
      name: withRole[1].trim(),
      role: withRole[2].trim(),
      arc: withRole[3].trim(),
    };
  }
  const noRole = /^(.+?)\s*[:：]\s*(.+)$/.exec(bullet);
  if (noRole) {
    return { name: noRole[1].trim(), role: "", arc: noRole[2].trim() };
  }
  return { name: bullet, role: "", arc: "" };
}

function parseStoryboard(
  raw: string,
  expectedChapterCount: number,
): ParsedStoryboard {
  const lines = raw.split(/\r?\n/).map((l) => l.trim());
  let title = "";
  let titleTranslation = "";
  let premise = "";
  let themes = "";
  const characters: BookCharacter[] = [];
  const chapters: ChapterSummary[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^chapter\s+\d+\s*[:：]/i.test(line)) break;
    if (!line) {
      i++;
      continue;
    }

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
    if (!premise && /^premise\s*[:：]/i.test(line)) {
      let p = line.replace(/^premise\s*[:：]\s*/i, "").trim();
      i++;
      while (i < lines.length) {
        const next = lines[i];
        if (!next) break;
        if (LABEL_RE.test(next)) break;
        if (/^[-•*]\s/.test(next)) break;
        p += (p ? " " : "") + next;
        i++;
      }
      premise = p;
      continue;
    }
    if (/^characters?\s*[:：]/i.test(line)) {
      const inline = line.replace(/^characters?\s*[:：]\s*/i, "").trim();
      if (inline) characters.push(parseCharacterBullet(inline));
      i++;
      while (i < lines.length) {
        const next = lines[i];
        if (!next) {
          i++;
          continue;
        }
        if (LABEL_RE.test(next)) break;
        if (!/^[-•*]\s/.test(next)) break;
        const bullet = next.replace(/^[-•*]\s+/, "").trim();
        if (bullet) characters.push(parseCharacterBullet(bullet));
        i++;
      }
      continue;
    }
    if (!themes && /^themes?\s*[:：]/i.test(line)) {
      themes = line.replace(/^themes?\s*[:：]\s*/i, "").trim();
      i++;
      continue;
    }
    i++;
  }

  if (!title) throw new Error('Storyboard is missing the "Title:" line');
  if (!titleTranslation)
    throw new Error('Storyboard is missing the "Translation:" line');
  if (!premise) throw new Error('Storyboard is missing the "Premise:" line');
  if (characters.length < 1)
    throw new Error(
      `Storyboard needs at least 1 main character under "Characters:" (got ${characters.length})`,
    );
  if (!themes) throw new Error('Storyboard is missing the "Themes:" line');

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
      throw new Error(`Chapter ${chapterIndex} is missing its English title`);
    }

    i++;
    while (i < lines.length && !lines[i]) i++;
    if (i >= lines.length || !/^summary\s*[:：]/i.test(lines[i])) {
      throw new Error(`Chapter ${chapterIndex} is missing its "Summary:" line`);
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

  return { title, titleTranslation, premise, characters, themes, chapters };
}

function makeBookId(title: string): string {
  return makeStoryId(title, "userbook");
}

/**
 * Phase 1 of "start a book": ask Opus to outline the book chapter-by-chapter.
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
  if (!Number.isFinite(chapterCount) || chapterCount < 5 || chapterCount > 30) {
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
    maxTokens: 8192,
    maxAttempts: STORYBOARD_MAX_ATTEMPTS,
    timeoutMs: STORY_TIMEOUT_MS,
    effort: WRITING_EFFORT,
    parse: (raw) => parseStoryboard(raw, rounded),
    retryHint: `Use the labeled plain-text format with all required sections: Title, Translation, Premise, Characters (2-5 entries as "- Name (role): arc" bullets), Themes, then exactly ${rounded} chapters numbered 1 through ${rounded}.`,
  });

  return {
    id: makeBookId(parsed.titleTranslation || parsed.title),
    title: parsed.title,
    titleTranslation: parsed.titleTranslation,
    description: trimmedDesc,
    premise: parsed.premise,
    characters: parsed.characters,
    themes: parsed.themes,
    chapters: parsed.chapters,
    chapterStoryIds: [],
    sentencesPerChapter: Math.round(sentencesPerChapter),
  };
}

function formatStoryboard(book: Book): string {
  const lines: string[] = [];
  lines.push(`Title: ${book.title}`);
  lines.push(`Translation: ${book.titleTranslation}`);
  if (book.premise) {
    lines.push("");
    lines.push(`Premise: ${book.premise}`);
  }
  if (book.characters && book.characters.length) {
    lines.push("");
    lines.push("Characters:");
    for (const c of book.characters) {
      const roleSuffix = c.role ? ` (${c.role})` : "";
      const arcSuffix = c.arc ? `: ${c.arc}` : "";
      lines.push(`- ${c.name}${roleSuffix}${arcSuffix}`);
    }
  }
  if (book.themes) {
    lines.push("");
    lines.push(`Themes: ${book.themes}`);
  }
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
- Maintain narrative continuity with the storyboard${prev ? " and the previous chapter" : ""}; do not contradict earlier events.
- Advance the book's central conflict / dramatic question (see Premise) — this chapter should move the stakes, not stall.
- Honor each character's arc and voice as planned in the Characters section. Choices, reactions, and dialogue must fit who they are at this point in their arc, not contradict it.
- Let the book's Themes surface through action, choices, and consequences — never stated as a moral and never lampshaded.
- Show character development through behavior and small moments; avoid telling the reader what a character is feeling when you can show it.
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
    `You are a Chinese language teacher writing chapters of a multi-chapter story for Chinese learners.
You respond in a strict plain-text format — never JSON, never markdown, never commentary.`,
    chapterUserPrompt(book, chapterIndex, prevChapterStory, sentenceCount),
    2,
    32000,
    CHAPTER_TIMEOUT_MS,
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
