import { Sentence, Story, Word } from "@/types/story";
import { callChat, ChatMessage, Effort, LlmConfig } from "./openRouter";

export const WRITING_EFFORT: Effort = "medium";
const TOKENIZE_EFFORT: Effort = "medium";
const TOKENIZE_CONCURRENCY = 6;
const SKELETON_MAX_ATTEMPTS = 2;
const TOKENIZE_MAX_ATTEMPTS = 4;
export const STORY_TIMEOUT_MS = 300_000;
export const CHAPTER_TIMEOUT_MS = 600_000;

const CJK_REGEX = /[㐀-鿿]/;

export interface GenerationProgress {
  phase: "story" | "tokenize";
  current?: number;
  total?: number;
}

export interface SkeletonSentence {
  chinese: string;
  english: string;
}

export interface Skeleton {
  title: string;
  titleTranslation: string;
  sentences: SkeletonSentence[];
}

/**
 * Call the model and parse the response, retrying with the prior bad response
 * fed back as feedback if parsing fails.
 */
export async function callWithParseRetry<T>(params: {
  apiKey: string;
  model: string;
  system: string;
  prompt: string;
  maxTokens: number;
  maxAttempts: number;
  parse: (raw: string) => T;
  /** Extra instruction appended to the retry prompt. */
  retryHint: string;
  /** Per-call abort budget; defaults to callChat's short one. */
  timeoutMs?: number;
  effort: Effort;
}): Promise<T> {
  const { prompt, maxAttempts, parse, retryHint, ...request } = params;
  const messages: ChatMessage[] = [{ role: "user", content: prompt }];
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const raw = await callChat({ ...request, messages });
    try {
      return parse(raw);
    } catch (e: any) {
      lastError = e instanceof Error ? e : new Error(String(e));
      messages.push({ role: "assistant", content: raw });
      messages.push({
        role: "user",
        content: `Your previous response could not be parsed: ${lastError.message}

Please resend in the exact required format. ${retryHint}`,
      });
    }
  }
  throw lastError ?? new Error("Failed to parse response after retries");
}

/** Strip optional markdown fences and trim whitespace. */
function extractJson(raw: string): string {
  let s = raw.trim();
  if (s.startsWith("```")) {
    s = s.replace(/^```(?:json)?\s*/i, "");
    s = s.replace(/```\s*$/i, "");
  }
  return s.trim();
}

const SKELETON_SYSTEM = `You are a Chinese language teacher writing short stories for Chinese learners.
You respond in a strict plain-text format — never JSON, never markdown, never commentary.`;

function skeletonUserPrompt(
  description: string,
  sentenceCount: number,
): string {
  return `Write a Chinese story of approximately ${sentenceCount} sentences based on this description:

"""
${description}
"""

Requirements:
- Natural-sounding Chinese, not word-for-word translation from English.
- Use Chinese full-width punctuation (，。！？) in the Chinese text.

OUTPUT FORMAT — follow EXACTLY, with no deviation, no extra commentary, no markdown:

Line 1: Title: <pinyin title with tone marks>
Line 2: Translation: <English title>
Line 3: (blank)

Then, for each sentence, two consecutive lines:
- The Chinese sentence.
- The English translation.

Separate sentence pairs with a single blank line. Do not number sentences. Do not add any other lines.

Example output (format only — do not copy the content):

Title: Xiǎo Māo
Translation: Little Cat

从前有一只小猫。
Once there was a little cat.

小猫住在森林里。
The cat lived in the forest.`;
}

export function parseSkeleton(raw: string): Skeleton {
  const lines = raw.split(/\r?\n/).map((l) => l.trim());

  let title = "";
  let titleTranslation = "";
  const bodyLines: string[] = [];

  for (const line of lines) {
    if (!title && /^title\s*[:：]/i.test(line)) {
      title = line.replace(/^title\s*[:：]\s*/i, "").trim();
      continue;
    }
    if (!titleTranslation && /^translation\s*[:：]/i.test(line)) {
      titleTranslation = line.replace(/^translation\s*[:：]\s*/i, "").trim();
      continue;
    }
    if (line) bodyLines.push(line);
  }

  if (!title) throw new Error('Skeleton is missing the "Title:" line');
  if (!titleTranslation)
    throw new Error('Skeleton is missing the "Translation:" line');
  if (bodyLines.length === 0) throw new Error("Skeleton has no sentences");
  if (bodyLines.length % 2 !== 0) {
    throw new Error(
      `Skeleton has an odd number of sentence lines (${bodyLines.length}); expected alternating Chinese/English pairs`,
    );
  }

  const sentences: SkeletonSentence[] = [];
  for (let i = 0; i < bodyLines.length; i += 2) {
    const chinese = bodyLines[i];
    const english = bodyLines[i + 1];
    if (!CJK_REGEX.test(chinese)) {
      throw new Error(
        `Expected a Chinese sentence on line pair #${i / 2 + 1}, got: "${chinese.slice(0, 60)}"`,
      );
    }
    if (CJK_REGEX.test(english)) {
      throw new Error(
        `Expected an English translation on line pair #${i / 2 + 1}, got: "${english.slice(0, 60)}"`,
      );
    }
    sentences.push({ chinese, english });
  }

  return { title, titleTranslation, sentences };
}

/**
 * Run the skeleton-generation phase on the complex-task model and parse the
 * plain-text response back into a Skeleton, retrying on parse error.
 */
export async function runSkeletonRequest(
  llm: LlmConfig,
  system: string,
  userPrompt: string,
  maxAttempts: number = SKELETON_MAX_ATTEMPTS,
  maxTokens: number = 16000,
  timeoutMs: number = STORY_TIMEOUT_MS,
): Promise<Skeleton> {
  return callWithParseRetry({
    apiKey: llm.apiKey,
    model: llm.complexModel,
    system,
    prompt: userPrompt,
    maxTokens,
    maxAttempts,
    timeoutMs,
    effort: WRITING_EFFORT,
    parse: parseSkeleton,
    retryHint:
      'No JSON, no markdown fences, no commentary. Start with "Title:" on line 1 and "Translation:" on line 2.',
  });
}

const TOKENIZE_SYSTEM = `You tokenize single Chinese sentences into word tokens for a learner-focused reader app.
You always respond with a single JSON object and no surrounding prose.

Each token is one tappable word. Rules:

WORD BOUNDARIES
- Split on every natural pinyin space. One entry per syllable group.
- Verb + result complements: separate entries (看 + 到, not 看到).
- Adjective + noun pairs: separate entries (大 + 声).
- Ordinal prefix + number: separate entries (第 + 一).
- Tight compounds with no internal pinyin space stay as one entry (从前, 森林, 告诉).
- Proper nouns (names, places, titles) stay as one entry even with spaces in pinyin.
- Aspect particles 了, 着, 过, 的, 地, 得 are always their own entry, separate from the preceding verb/adjective.
- Chinese punctuation (，。！？：) is its own token with normalizedPinyin "".

FIELDS
- chinese: the exact Chinese segment (may be 1+ characters). Concatenating all word.chinese values must equal the original sentence.
- displayPinyin: what the user sees. Lowercase with tone marks; capitalize the first word of the sentence; add a trailing space after every word UNLESS the next token is punctuation or end of sentence; no internal spaces (except for names).
- normalizedPinyin: lowercase, tone marks preserved, no spaces/punctuation. Single syllable: "kàn". Tight compound: "cóngqián". Name: "xiǎohóngmào". Punctuation: "".
- english: contextual gloss aimed at beginners. Keep most simple (1-4 words). For grammar particles, use parenthetical descriptions ("(completed action marker)"). For tight compounds, break down components when helpful ("once upon a time (cóng = from, qián = before)"). For measure words, explain what they measure.

OUTPUT FORMAT
Return exactly:
{
  "words": [
    { "chinese": "从前", "displayPinyin": "Cóngqián ", "normalizedPinyin": "cóngqián", "english": "once upon a time (cóng = from, qián = before)" },
    { "chinese": "有", "displayPinyin": "yǒu ", "normalizedPinyin": "yǒu", "english": "there is/are" },
    { "chinese": "。", "displayPinyin": "。", "normalizedPinyin": "", "english": "." }
  ]
}`;

function tokenizeUserPrompt(chinese: string, english: string): string {
  return `Tokenize this sentence:

Chinese: ${chinese}
English: ${english}

Respond with only the JSON object.`;
}

interface TokenizeResponse {
  words: Word[];
}

/** A character that belongs to a word: hanzi, digits, latin. The rest is punctuation. */
const WORD_CHAR =
  /[0-9A-Za-z\u00c0-\u024f\u3007\u3400-\u9fff\uf900-\ufaff\ud800-\udfff]/;

/**
 * Lay the model's words back over the sentence they came from.
 *
 * Only the words are taken from the model. Punctuation and the spaces between
 * words are rebuilt from the sentence itself, because models (cheaper ones
 * especially) drop commas, shuffle closing quotes and forget spaces, and the
 * reader shows exactly what is stored here. A word that doesn't match the text
 * is a real error, so it throws and the sentence is retried.
 */
export function alignWords(words: Word[], sentence: string): Word[] {
  const out: Word[] = [];
  let pos = 0;

  const takePunctuation = () => {
    while (pos < sentence.length && !WORD_CHAR.test(sentence[pos])) {
      const start = pos++;
      // Keep doubled marks (…… and ——) together as one token.
      while (sentence[pos] === sentence[start]) pos++;
      const mark = sentence.slice(start, pos).trim();
      if (mark) {
        out.push({
          chinese: mark,
          displayPinyin: mark,
          normalizedPinyin: "",
          english: mark,
        });
      }
    }
  };

  for (const word of words) {
    const letters = [...word.chinese.matchAll(new RegExp(WORD_CHAR, "g"))];
    if (letters.length === 0) continue;
    const chinese = word.chinese.slice(
      letters[0].index,
      letters[letters.length - 1].index + 1,
    );
    takePunctuation();
    if (!sentence.startsWith(chinese, pos)) {
      throw new Error(
        `The words do not add up to the sentence: expected "${sentence.slice(pos, pos + 10)}" but got "${chinese}"`,
      );
    }
    pos += chinese.length;
    const normalizedPinyin = word.normalizedPinyin
      .toLowerCase()
      .replace(/\s+/g, "");
    if (!normalizedPinyin || !word.displayPinyin.trim()) {
      throw new Error(`"${chinese}" is missing its pinyin`);
    }
    out.push({
      chinese,
      displayPinyin: word.displayPinyin.trim(),
      normalizedPinyin,
      english: word.english,
    });
  }
  takePunctuation();
  if (pos < sentence.length) {
    throw new Error(
      `The words stop before the end of the sentence; missing "${sentence.slice(pos)}"`,
    );
  }

  return out.map((word, i) => {
    const spaced = word.normalizedPinyin && out[i + 1]?.normalizedPinyin;
    return spaced ? { ...word, displayPinyin: word.displayPinyin + " " } : word;
  });
}

function parseTokenizeResponse(raw: string, sentence: string): Word[] {
  let parsed: TokenizeResponse;
  try {
    parsed = JSON.parse(extractJson(raw)) as TokenizeResponse;
  } catch (e: any) {
    throw new Error(`Invalid JSON: ${e?.message ?? e}`);
  }
  if (!parsed || !Array.isArray(parsed.words) || parsed.words.length === 0) {
    throw new Error('JSON must have a non-empty "words" array');
  }
  for (const w of parsed.words) {
    if (
      typeof w.chinese !== "string" ||
      typeof w.displayPinyin !== "string" ||
      typeof w.normalizedPinyin !== "string" ||
      typeof w.english !== "string"
    ) {
      throw new Error(
        "Each word needs string fields: chinese, displayPinyin, normalizedPinyin, english",
      );
    }
  }
  return alignWords(parsed.words, sentence);
}

async function tokenizeSentence(
  chinese: string,
  english: string,
  llm: LlmConfig,
): Promise<Word[]> {
  return callWithParseRetry({
    apiKey: llm.apiKey,
    model: llm.basicModel,
    system: TOKENIZE_SYSTEM,
    prompt: tokenizeUserPrompt(chinese, english),
    maxTokens: 8000,
    maxAttempts: TOKENIZE_MAX_ATTEMPTS,
    effort: TOKENIZE_EFFORT,
    parse: (raw) => parseTokenizeResponse(raw, chinese),
    retryHint:
      "Return ONLY the JSON object, no markdown fences, no commentary.",
  });
}

/**
 * Tokenize every sentence in a skeleton in parallel and return the populated Sentence[].
 */
export async function tokenizeSkeleton(
  skeleton: Skeleton,
  llm: LlmConfig,
  onProgress?: (p: GenerationProgress) => void,
): Promise<Sentence[]> {
  const total = skeleton.sentences.length;
  const results: Word[][] = new Array(total);
  let done = 0;
  let firstError: Error | null = null;
  onProgress?.({ phase: "tokenize", current: 0, total });

  let cursor = 0;
  const takeNext = () => (cursor < total ? cursor++ : -1);

  const worker = async () => {
    while (true) {
      const i = takeNext();
      if (i < 0) return;
      if (firstError) return;
      try {
        results[i] = await tokenizeSentence(
          skeleton.sentences[i].chinese,
          skeleton.sentences[i].english,
          llm,
        );
        done++;
        onProgress?.({ phase: "tokenize", current: done, total });
      } catch (e: any) {
        if (!firstError) {
          const msg = e instanceof Error ? e.message : String(e);
          const preview = skeleton.sentences[i].chinese.slice(0, 30);
          firstError = new Error(
            `Tokenize failed at sentence ${i + 1}/${total} ("${preview}"…): ${msg}`,
          );
        }
        return;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(TOKENIZE_CONCURRENCY, total) }, () =>
      worker(),
    ),
  );

  if (firstError) throw firstError;

  return skeleton.sentences.map((s, i) => ({
    chineseText: s.chinese,
    englishTranslation: s.english,
    words: results[i],
  }));
}

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function makeStoryId(title: string, prefix: string = "user"): string {
  const slug = slugify(title) || "story";
  const suffix =
    Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return `${prefix}-${slug}-${suffix}`;
}

/**
 * Generate a user story.
 * Phase 1: the complex-task model writes a plain-text skeleton (title + alternating Chinese/English lines).
 * Phase 2: the basic-task model tokenizes each sentence in parallel, with bounded retries.
 */
export async function generateStory(
  description: string,
  llm: LlmConfig,
  sentenceCount: number,
  onProgress?: (p: GenerationProgress) => void,
): Promise<Story> {
  if (!llm.apiKey) {
    throw new Error("Set your OpenRouter API key in Settings to create stories.");
  }
  const trimmedDesc = description.trim();
  if (!trimmedDesc) {
    throw new Error("Please provide a description of the story.");
  }
  if (
    !Number.isFinite(sentenceCount) ||
    sentenceCount < 5 ||
    sentenceCount > 100
  ) {
    throw new Error("Story length must be between 5 and 100 sentences.");
  }

  onProgress?.({ phase: "story" });
  const skeleton = await runSkeletonRequest(
    llm,
    SKELETON_SYSTEM,
    skeletonUserPrompt(trimmedDesc, Math.round(sentenceCount)),
  );

  const sentences = await tokenizeSkeleton(skeleton, llm, onProgress);

  return {
    id: makeStoryId(skeleton.titleTranslation || skeleton.title),
    title: skeleton.title,
    titleTranslation: skeleton.titleTranslation,
    sentences,
  };
}
