import { Story, Word } from "@/types/story";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const STORY_MODEL = "claude-sonnet-4-6";
const TOKENIZE_MODEL = "claude-haiku-4-5-20251001";
const TOKENIZE_CONCURRENCY = 6;
const SKELETON_MAX_ATTEMPTS = 2;
const TOKENIZE_MAX_ATTEMPTS = 4;

const CJK_REGEX = /[\u3400-\u9fff]/;

export interface GenerationProgress {
  phase: "story" | "tokenize";
  current?: number;
  total?: number;
}

interface SkeletonSentence {
  chinese: string;
  english: string;
}

interface Skeleton {
  title: string;
  titleTranslation: string;
  sentences: SkeletonSentence[];
}

interface ContentBlock {
  type: string;
  text?: string;
}

interface AnthropicResponse {
  content: ContentBlock[];
  stop_reason?: string;
  error?: { type: string; message: string };
}

interface AnthropicRequestMessage {
  role: "user" | "assistant";
  content: string;
}

interface AnthropicRequestSystemBlock {
  type: "text";
  text: string;
  cache_control?: { type: "ephemeral" };
}

async function callAnthropic(
  apiKey: string,
  model: string,
  system: AnthropicRequestSystemBlock[],
  messages: AnthropicRequestMessage[],
  maxTokens: number,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": ANTHROPIC_VERSION,
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system,
        messages,
      }),
    });
  } catch (e: any) {
    throw new Error(`Network error calling Claude: ${e?.message ?? e}`);
  }

  const bodyText = await response.text();
  let parsed: AnthropicResponse;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    throw new Error(
      `Claude returned non-JSON response (${response.status}): ${bodyText.slice(0, 200)}`,
    );
  }

  if (!response.ok || parsed.error) {
    const msg = parsed.error?.message ?? `HTTP ${response.status}`;
    throw new Error(`Claude API error: ${msg}`);
  }

  const text = (parsed.content ?? [])
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string)
    .join("");
  if (!text) throw new Error("Claude returned an empty response");
  return text;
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

const SKELETON_SYSTEM = `You are a Chinese language teacher writing short stories for HSK 1-3 learners.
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
- HSK 1-3 level vocabulary and grammar.
- Each sentence: 5-12 words, simple structure.
- Reuse core vocabulary across sentences so learners see words multiple times.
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

function parseSkeleton(raw: string): Skeleton {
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

async function generateSkeleton(
  description: string,
  sentenceCount: number,
  apiKey: string,
): Promise<Skeleton> {
  const system: AnthropicRequestSystemBlock[] = [
    { type: "text", text: SKELETON_SYSTEM },
  ];
  const userPrompt = skeletonUserPrompt(description, sentenceCount);
  const messages: AnthropicRequestMessage[] = [
    { role: "user", content: userPrompt },
  ];

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= SKELETON_MAX_ATTEMPTS; attempt++) {
    const raw = await callAnthropic(
      apiKey,
      STORY_MODEL,
      system,
      messages,
      4096,
    );
    try {
      return parseSkeleton(raw);
    } catch (e: any) {
      lastError = e instanceof Error ? e : new Error(String(e));
      if (attempt >= SKELETON_MAX_ATTEMPTS) break;
      messages.push({ role: "assistant", content: raw });
      messages.push({
        role: "user",
        content: `Your previous response could not be parsed: ${lastError.message}

Please resend the entire story in the exact required format. No JSON, no markdown fences, no commentary. Start with "Title:" on line 1 and "Translation:" on line 2.`,
      });
    }
  }
  throw new Error(
    `Failed to parse story skeleton after ${SKELETON_MAX_ATTEMPTS} attempts: ${lastError?.message}`,
  );
}

// Long, reusable system prompt — cached with ephemeral cache_control so repeated
// tokenization calls within a few minutes don't re-pay its cost.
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

function parseTokenizeResponse(raw: string): Word[] {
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
  return parsed.words;
}

async function tokenizeSentence(
  chinese: string,
  english: string,
  apiKey: string,
): Promise<Word[]> {
  const system: AnthropicRequestSystemBlock[] = [
    {
      type: "text",
      text: TOKENIZE_SYSTEM,
      cache_control: { type: "ephemeral" },
    },
  ];
  const messages: AnthropicRequestMessage[] = [
    { role: "user", content: tokenizeUserPrompt(chinese, english) },
  ];

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= TOKENIZE_MAX_ATTEMPTS; attempt++) {
    const raw = await callAnthropic(
      apiKey,
      TOKENIZE_MODEL,
      system,
      messages,
      2048,
    );
    try {
      return parseTokenizeResponse(raw);
    } catch (e: any) {
      lastError = e instanceof Error ? e : new Error(String(e));
      if (attempt >= TOKENIZE_MAX_ATTEMPTS) break;
      messages.push({ role: "assistant", content: raw });
      messages.push({
        role: "user",
        content: `Your previous response could not be parsed: ${lastError.message}

Please resend ONLY the JSON object, no markdown fences, no commentary.`,
      });
    }
  }
  throw new Error(
    `Failed to tokenize "${chinese}" after ${TOKENIZE_MAX_ATTEMPTS} attempts: ${lastError?.message}`,
  );
}

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function makeStoryId(title: string): string {
  const slug = slugify(title) || "story";
  const suffix =
    Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return `user-${slug}-${suffix}`;
}

/**
 * Generate a user story using the Claude API.
 * Phase 1: ask Sonnet for a plain-text skeleton (title + alternating Chinese/English lines).
 * Phase 2: ask Haiku to tokenize each sentence in parallel (with prompt caching + bounded retries).
 */
export async function generateStory(
  description: string,
  apiKey: string,
  sentenceCount: number,
  onProgress?: (p: GenerationProgress) => void,
): Promise<Story> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error("Set your Claude API key in Settings to create stories.");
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
  const skeleton = await generateSkeleton(
    trimmedDesc,
    Math.round(sentenceCount),
    trimmedKey,
  );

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
          trimmedKey,
        );
        done++;
        onProgress?.({ phase: "tokenize", current: done, total });
      } catch (e: any) {
        if (!firstError)
          firstError = e instanceof Error ? e : new Error(String(e));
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

  return {
    id: makeStoryId(skeleton.titleTranslation || skeleton.title),
    title: skeleton.title,
    titleTranslation: skeleton.titleTranslation,
    sentences: skeleton.sentences.map((s, i) => ({
      chineseText: s.chinese,
      englishTranslation: s.english,
      words: results[i],
    })),
  };
}
