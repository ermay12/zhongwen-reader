import { Directory, File, Paths } from "expo-file-system";

import { SentenceAudioRange, StoryAudio } from "@/types/audio";
import { Sentence } from "@/types/story";
import type * as ElevenLabs from "@elevenlabs/elevenlabs-js/api";
import { TextToSpeechClient } from "@elevenlabs/elevenlabs-js/api/resources/textToSpeech/client/Client";
import {
  ElevenLabsError,
  ElevenLabsTimeoutError,
} from "@elevenlabs/elevenlabs-js/errors";

const MODEL_ID = "eleven_v3";
const LANGUAGE_CODE = "zh";
const SENTENCE_SEPARATOR = "\n";
const REQUEST_TIMEOUT_MS = 300_000;
/** eleven_v3 caps one request at 5,000 characters (multilingual_v2 allowed 10,000). */
const MAX_REQUEST_CHARS = 5_000;
/**
 * Output defaults to `mp3_44100_128`, so seconds ~= bytes * 8 / 128000. Used only
 * as a floor: if the returned audio is drastically shorter than the alignment
 * claims, the model stopped speaking early while still reporting alignment for
 * the whole text, and every sentence past the cut would seek past end-of-file
 * and play nothing.
 */
const MP3_BITS_PER_SECOND = 128_000;
const MIN_AUDIO_COVERAGE = 0.9;

export interface AudioGenerationProgress {
  phase: "request" | "parse" | "write";
}

type Alignment = ElevenLabs.CharacterAlignmentResponseModel;

let cachedClient: { apiKey: string; client: TextToSpeechClient } | null = null;

function getClient(apiKey: string): TextToSpeechClient {
  if (cachedClient?.apiKey === apiKey) return cachedClient.client;
  const client = new TextToSpeechClient({
    apiKey,
    maxRetries: 0,
  });
  cachedClient = { apiKey, client };
  return client;
}

export function estimateAudioCredits(sentences: Sentence[]): number {
  if (sentences.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < sentences.length; i++) {
    total += sentences[i].chineseText.length;
    if (i < sentences.length - 1) total += SENTENCE_SEPARATOR.length;
  }
  return total;
}

function buildFullText(sentences: Sentence[]): {
  fullText: string;
  ranges: { start: number; end: number }[];
} {
  const ranges: { start: number; end: number }[] = [];
  let cursor = 0;
  const parts: string[] = [];
  for (let i = 0; i < sentences.length; i++) {
    const text = sentences[i].chineseText;
    const start = cursor;
    parts.push(text);
    cursor += text.length;
    const end = cursor;
    ranges.push({ start, end });
    if (i < sentences.length - 1) {
      parts.push(SENTENCE_SEPARATOR);
      cursor += SENTENCE_SEPARATOR.length;
    }
  }
  return { fullText: parts.join(""), ranges };
}

function isUsableAlignment(
  a: Alignment | undefined,
  fullText: string,
): a is Alignment {
  return (
    !!a &&
    Array.isArray(a.characters) &&
    Array.isArray(a.characterStartTimesSeconds) &&
    Array.isArray(a.characterEndTimesSeconds) &&
    a.characters.length === fullText.length &&
    a.characterStartTimesSeconds.length === fullText.length &&
    a.characterEndTimesSeconds.length === fullText.length
  );
}

function pickAlignment(
  payload: ElevenLabs.AudioWithTimestampsResponse,
  fullText: string,
): Alignment {
  const got = payload.alignment?.characters?.length;
  if (isUsableAlignment(payload.alignment, fullText)) return payload.alignment;
  if (isUsableAlignment(payload.normalizedAlignment, fullText)) {
    return payload.normalizedAlignment;
  }
  if (got == null) {
    throw new Error("ElevenLabs response missing alignment data.");
  }
  throw new Error(
    `Alignment length (${got}) does not match input text length (${fullText.length}). Cannot map sentences.`,
  );
}

function deriveTimestamps(
  alignment: Alignment,
  ranges: { start: number; end: number }[],
): SentenceAudioRange[] {
  const result: SentenceAudioRange[] = [];
  for (const r of ranges) {
    if (r.start >= r.end) {
      throw new Error("Empty sentence range while extracting timestamps.");
    }
    const startSeconds = alignment.characterStartTimesSeconds[r.start];
    const endSeconds = alignment.characterEndTimesSeconds[r.end - 1];
    if (
      typeof startSeconds !== "number" ||
      typeof endSeconds !== "number" ||
      !Number.isFinite(startSeconds) ||
      !Number.isFinite(endSeconds)
    ) {
      throw new Error("Alignment returned non-numeric timestamps.");
    }
    result.push({ startSeconds, endSeconds });
  }
  return result;
}

/**
 * A StoryAudio whose segments are empty is worse than no StoryAudio at all: the
 * reader stops falling back to device TTS and just plays silence, with nothing
 * on screen to say why. Refuse to persist one — the caller surfaces the throw
 * and the story keeps working on TTS.
 */
function assertUsableTimestamps(
  timestamps: SentenceAudioRange[],
  approxAudioSeconds: number,
): void {
  const empty = timestamps.filter((r) => !(r.endSeconds > r.startSeconds)).length;
  if (empty > 0) {
    throw new Error(
      `ElevenLabs returned ${empty} of ${timestamps.length} sentences with zero-length timing, so playback would be silent. The model may not support character timestamps for this request.`,
    );
  }
  const claimedEnd = timestamps[timestamps.length - 1].endSeconds;
  if (claimedEnd > 0 && approxAudioSeconds < claimedEnd * MIN_AUDIO_COVERAGE) {
    throw new Error(
      `ElevenLabs returned timings running to ${claimedEnd.toFixed(1)}s but only ~${approxAudioSeconds.toFixed(1)}s of audio, so later sentences would play nothing. Try generating audio for a shorter story.`,
    );
  }
}

function readErrorBody(body: unknown): string | null {
  if (typeof body === "string") return body || null;
  if (body && typeof body === "object") {
    const detail = (body as { detail?: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (detail && typeof detail === "object") {
      const d = detail as { message?: string; status?: string };
      if (d.message) return d.message;
      if (d.status) return d.status;
    }
  }
  return null;
}

function getAudioFile(storyId: string): File {
  const dir = new Directory(Paths.document, "audio");
  if (!dir.exists) dir.create({ intermediates: true });
  return new File(dir, `${storyId}.mp3`);
}

export function getAudioFileUri(storyId: string): string {
  return getAudioFile(storyId).uri;
}

export function deleteAudioFile(storyId: string): void {
  const file = getAudioFile(storyId);
  if (file.exists) {
    try {
      file.delete();
    } catch (e) {
      console.warn("Failed to delete audio file", storyId, e);
    }
  }
}

/**
 * Generate ElevenLabs audio for an entire story/chapter in a single call so the
 * model has full context, then derive per-sentence start/end timestamps from
 * the returned character-level alignment.
 *
 * Writes the mp3 to `${doc}/audio/${storyId}.mp3` and returns the StoryAudio
 * record that should be persisted via `useStoryAudio`.
 */
export async function generateStoryAudio(
  storyId: string,
  sentences: Sentence[],
  apiKey: string,
  voiceId: string,
  onProgress?: (p: AudioGenerationProgress) => void,
): Promise<StoryAudio> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error(
      "Set your ElevenLabs API key in Settings to generate audio.",
    );
  }
  const trimmedVoice = voiceId.trim();
  if (!trimmedVoice) {
    throw new Error("Set an ElevenLabs voice ID in Settings.");
  }
  if (sentences.length === 0) {
    throw new Error("Cannot generate audio for an empty story.");
  }

  const { fullText, ranges } = buildFullText(sentences);
  if (fullText.length > MAX_REQUEST_CHARS) {
    throw new Error(
      `This story is ${fullText.length} characters; ${MODEL_ID} accepts at most ${MAX_REQUEST_CHARS} per request. Generate audio for a shorter story or use fewer sentences per chapter.`,
    );
  }

  onProgress?.({ phase: "request" });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let payload: ElevenLabs.AudioWithTimestampsResponse;
  try {
    payload = await getClient(trimmedKey).convertWithTimestamps(
      trimmedVoice,
      {
        text: fullText,
        modelId: MODEL_ID,
        languageCode: LANGUAGE_CODE,
      },
      {
        abortSignal: controller.signal,
        timeoutInSeconds: Math.ceil(REQUEST_TIMEOUT_MS / 1000),
      },
    );
  } catch (e: any) {
    if (
      controller.signal.aborted ||
      e?.name === "AbortError" ||
      e instanceof ElevenLabsTimeoutError
    ) {
      throw new Error(
        `ElevenLabs call timed out after ${Math.round(REQUEST_TIMEOUT_MS / 1000)}s — check your network, or generate audio for a shorter story.`,
      );
    }
    if (e instanceof ElevenLabsError && e.statusCode != null) {
      throw new Error(
        `ElevenLabs API error (${e.statusCode}): ${readErrorBody(e.body) ?? e.message}`,
      );
    }
    throw new Error(`Network error calling ElevenLabs: ${e?.message ?? e}`);
  } finally {
    clearTimeout(timeoutId);
  }

  onProgress?.({ phase: "parse" });
  if (!payload.audioBase64 || typeof payload.audioBase64 !== "string") {
    throw new Error("ElevenLabs response missing audio data.");
  }
  const alignment = pickAlignment(payload, fullText);
  const sentenceTimestamps = deriveTimestamps(alignment, ranges);
  const approxAudioSeconds =
    ((payload.audioBase64.length * 3) / 4) * (8 / MP3_BITS_PER_SECOND);
  assertUsableTimestamps(sentenceTimestamps, approxAudioSeconds);
  const durationSeconds =
    alignment.characterEndTimesSeconds[
      alignment.characterEndTimesSeconds.length - 1
    ] ?? sentenceTimestamps[sentenceTimestamps.length - 1].endSeconds;

  onProgress?.({ phase: "write" });
  const file = getAudioFile(storyId);
  if (file.exists) file.delete();
  file.create();
  file.write(payload.audioBase64, { encoding: "base64" });

  return {
    storyId,
    audioPath: file.uri,
    durationSeconds,
    sentenceTimestamps,
    voiceId: trimmedVoice,
    createdAt: Date.now(),
  };
}
