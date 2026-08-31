import { Directory, File, FileHandle, Paths } from "expo-file-system";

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
const REQUEST_TIMEOUT_MS = 1_000_000;
/** Pinned: the per-chunk time offsets are byte-derived, which needs a known CBR. */
const OUTPUT_FORMAT = "mp3_44100_128";
const MP3_BITS_PER_SECOND = 128_000;

/**
 * v3 caps a request by audio *duration*, not input length: it accepts the
 * documented 5,000 characters, stops speaking at ~540s and pads the rest with
 * repeated timestamps, so the alignment length and the coverage check both
 * still pass (3,502 and 4,906 characters each produced ~541s). Only the
 * collapsed tail `assertUsableTimestamps` looks for catches it. Hence a seconds
 * budget — do not simplify this back to a flat character limit — and a
 * CHARS_PER_SECOND under the measured ~4.0, so an error under-fills a chunk.
 */
const MODEL_MAX_AUDIO_SECONDS = 540;
const CHARS_PER_SECOND = 3.5;
const MAX_CHUNK_CHARS = Math.floor(
  MODEL_MAX_AUDIO_SECONDS * 0.75 * CHARS_PER_SECOND,
);
const CHUNK_TARGET_SENTENCES = 150;
const CHUNK_OVERLAP_SENTENCES = 10;
/** a chunk's audio must cover this much of the timeline its alignment claims. */
const MIN_AUDIO_COVERAGE = 0.9;

/**
 * Sentences start slightly before their first stamped syllable: an mp3 seek
 * snaps to a ~26ms frame boundary and the frames just after it decode without
 * their bit reservoir, and without a run-up both losses land on the first
 * syllable. The floor, not the measured gap, carries it — v3 stretches a
 * sentence's final end-stamp over the pause after it, so the gap often reads ~0
 * on an audible pause. Baked into the stored spans: changing it means
 * regenerating existing audio.
 */
const LEAD_IN_MIN_SECONDS = 0.15;
const LEAD_IN_MAX_SECONDS = 3;
const LEAD_IN_GAP_SHARE = 0.8;
const MAX_ONSET_RECOVERY_SECONDS = 0.6;

const COPY_BUFFER_BYTES = 512 * 1024;

export interface AudioGenerationProgress {
  phase: "request" | "parse" | "write";
  /** 1-based index of the chunk being generated. */
  chunkIndex: number;
  chunkCount: number;
}

type Alignment = ElevenLabs.CharacterAlignmentResponseModel;

interface AudioChunk {
  /** Sentence range sent to the model, `[start, end)`. */
  start: number;
  end: number;
  /** Sentence range this chunk's rendition is the one we keep, `[keepStart, keepEnd)`. */
  keepStart: number;
  keepEnd: number;
}

let cachedClient: { apiKey: string; client: TextToSpeechClient } | null = null;

function getClient(apiKey: string): TextToSpeechClient {
  if (cachedClient?.apiKey === apiKey) return cachedClient.client;
  const client = new TextToSpeechClient({ apiKey, maxRetries: 0 });
  cachedClient = { apiKey, client };
  return client;
}

/**
 * Split a story into overlapping request chunks.
 *
 * Chunks overlap so the model sees real context on both sides of a join rather
 * than starting each request cold. Overlapped sentences are voiced twice, so
 * each chunk owns only up to a seam at the midpoint of the overlap; ownership is
 * contiguous, and `generateStoryAudio` throws if any sentence ends up unclaimed.
 */
function buildChunks(sentences: Sentence[]): AudioChunk[] {
  const n = sentences.length;
  if (n === 0) return [];

  const spans: { start: number; end: number }[] = [];
  let start = 0;
  while (start < n) {
    let end = start;
    let chars = 0;
    while (end < n) {
      const add =
        sentences[end].chineseText.length +
        (end > start ? SENTENCE_SEPARATOR.length : 0);
      const full =
        chars + add > MAX_CHUNK_CHARS || end - start >= CHUNK_TARGET_SENTENCES;
      // Always take at least one sentence, even an over-long one, or we'd spin.
      if (end > start && full) break;
      chars += add;
      end++;
    }
    spans.push({ start, end });
    if (end >= n) break;
    // Step back by the overlap, but never far enough to stall.
    let next = Math.max(start + 1, end - CHUNK_OVERLAP_SENTENCES);
    let overlapChars = 0;
    for (let i = next; i < end; i++) {
      overlapChars +=
        sentences[i].chineseText.length + SENTENCE_SEPARATOR.length;
    }
    // Without this an over-long sentence stalls the chunker: the next chunk
    // would fill up before reaching it and stop at `end` again.
    if (overlapChars + sentences[end].chineseText.length > MAX_CHUNK_CHARS) {
      next = end;
    }
    start = next;
  }

  let seam = 0;
  return spans.map((span, i) => {
    // Clamps only bite on pathological spans (a single over-long sentence); they
    // keep ownership non-decreasing and inside this chunk's own audio, leaving
    // any gap for the unclaimed-sentence check to report.
    const keepStart = Math.max(seam, span.start);
    const keepEnd =
      i === spans.length - 1
        ? n
        : Math.min(
            span.end,
            Math.max(
              keepStart,
              Math.floor((span.end + spans[i + 1].start) / 2),
            ),
          );
    seam = keepEnd;
    return { start: span.start, end: span.end, keepStart, keepEnd };
  });
}

/**
 * The exact text sent for a chunk, plus each sentence's character range within
 * it. Built together so the alignment offsets can't drift from the request.
 */
function buildChunkText(
  sentences: Sentence[],
  chunk: AudioChunk,
): { text: string; ranges: { start: number; end: number }[] } {
  const parts: string[] = [];
  const ranges: { start: number; end: number }[] = [];
  let cursor = 0;
  for (let i = chunk.start; i < chunk.end; i++) {
    if (i > chunk.start) {
      parts.push(SENTENCE_SEPARATOR);
      cursor += SENTENCE_SEPARATOR.length;
    }
    const text = sentences[i].chineseText;
    parts.push(text);
    ranges.push({ start: cursor, end: cursor + text.length });
    cursor += text.length;
  }
  return { text: parts.join(""), ranges };
}

/**
 * Estimate the ElevenLabs character credits a generation will consume. Billing
 * is per character sent and the overlap between chunks is sent twice, so this
 * sums the chunks rather than the story.
 */
export function estimateAudioCredits(sentences: Sentence[]): number {
  return buildChunks(sentences).reduce(
    (total, chunk) => total + buildChunkText(sentences, chunk).text.length,
    0,
  );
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

/** Whitelist, so an unrecognized symbol counts as silent rather than speech. */
function isSpokenCharacter(ch: string | undefined): boolean {
  const c = ch?.codePointAt(0) ?? 0;
  return (
    (c >= 0x4e00 && c <= 0x9fff) || // CJK unified ideographs
    (c >= 0x3400 && c <= 0x4dbf) || // ... extension A
    (c >= 0xf900 && c <= 0xfaff) || // ... compatibility ideographs
    (c >= 0x30 && c <= 0x39) || // digits
    (c >= 0x41 && c <= 0x5a) ||
    (c >= 0x61 && c <= 0x7a) // latin letters
  );
}

/**
 * Collapse each sentence's per-character alignment into one {start, end} span.
 *
 * Deliberately min/max over the characters that carry real timing rather than
 * reading the first and last character's stamps: a Chinese sentence almost
 * always ends in punctuation, and an unvoiced character is stamped with zero or
 * an anchor value, which yields a zero or negative duration indistinguishable
 * from the model having skipped the sentence. A sentence with nothing voiced
 * gets a zero span, which `assertUsableTimestamps` then rejects.
 *
 * That test drops a *spoken* character too when the model stamps one
 * degenerately, and losing the leading one costs a whole syllable. So if the
 * dropped leading characters are speech, the onset falls back to the slot the
 * sentence opens on — slots are contiguous, so that is where the preceding
 * character ended. Leading punctuation is left alone: its slot holds the
 * inter-sentence pause, which would play as silence.
 */
function deriveTimestamps(
  alignment: Alignment,
  ranges: { start: number; end: number }[],
): SentenceAudioRange[] {
  const st = alignment.characterStartTimesSeconds;
  const en = alignment.characterEndTimesSeconds;
  const spans: SentenceAudioRange[] = [];
  let previousEnd = 0;

  for (const r of ranges) {
    if (r.start >= r.end) {
      throw new Error("Empty sentence range while extracting timestamps.");
    }
    let startSeconds = Number.POSITIVE_INFINITY;
    let endSeconds = Number.NEGATIVE_INFINITY;
    let voiced = 0;
    let droppedLeadingSpeech = false;
    for (let i = r.start; i < r.end; i++) {
      const a = st[i];
      const b = en[i];
      // b <= a means silent: punctuation, whitespace, or never spoken at all.
      if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) {
        if (voiced === 0 && isSpokenCharacter(alignment.characters[i])) {
          droppedLeadingSpeech = true;
        }
        continue;
      }
      if (a < startSeconds) startSeconds = a;
      if (b > endSeconds) endSeconds = b;
      voiced++;
    }
    if (voiced === 0) {
      spans.push({ startSeconds: 0, endSeconds: 0 });
      continue;
    }

    let onset = startSeconds;
    if (droppedLeadingSpeech) {
      const slotStart = st[r.start];
      // Bounded: a dropped character can carry a bare 0.
      if (
        Number.isFinite(slotStart) &&
        slotStart >= 0 &&
        slotStart < onset &&
        onset - slotStart <= MAX_ONSET_RECOVERY_SECONDS
      ) {
        onset = slotStart;
      }
    }

    const gap = Math.max(0, onset - previousEnd);
    const leadIn = Math.min(
      LEAD_IN_MAX_SECONDS,
      Math.max(LEAD_IN_MIN_SECONDS, gap * LEAD_IN_GAP_SHARE),
    );
    spans.push({
      startSeconds: Math.max(0, onset - leadIn),
      endSeconds,
    });
    previousEnd = endSeconds;
  }

  return spans;
}

/**
 * A StoryAudio with empty or uncovered segments is worse than none: the reader
 * stops falling back to device TTS and plays silence with nothing on screen to
 * say why. Refuse to persist one.
 */
function assertUsableTimestamps(
  timestamps: SentenceAudioRange[],
  audioSeconds: number,
): void {
  const empty: number[] = [];
  timestamps.forEach((r, i) => {
    if (!(r.endSeconds > r.startSeconds)) empty.push(i);
  });

  if (empty.length > 0) {
    const first = empty[0];
    const last = empty[empty.length - 1];
    // A collapsed run reaching the end is the signature of the model giving up
    // partway and stamping everything left over with one timestamp.
    const isTruncatedTail =
      last === timestamps.length - 1 &&
      empty.length === timestamps.length - first;
    if (isTruncatedTail) {
      throw new Error(
        `ElevenLabs stopped speaking after sentence ${first} of ${timestamps.length}. The model caps one request at about ${Math.round(MODEL_MAX_AUDIO_SECONDS / 60)} minutes of audio and pads whatever it did not voice, so this chunk asked for more speech than a single request can produce.`,
      );
    }
    throw new Error(
      `ElevenLabs returned ${empty.length} of ${timestamps.length} sentences with zero-length timing (first at sentence ${first + 1}, last at ${last + 1}), so those sentences would play silently.`,
    );
  }

  const claimedEnd = timestamps[timestamps.length - 1].endSeconds;
  if (claimedEnd > 0 && audioSeconds < claimedEnd * MIN_AUDIO_COVERAGE) {
    throw new Error(
      `ElevenLabs returned timings running to ${claimedEnd.toFixed(1)}s but only ~${audioSeconds.toFixed(1)}s of audio, so later sentences would play nothing.`,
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

function getAudioDir(): Directory {
  const dir = new Directory(Paths.document, "audio");
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

function getAudioFile(storyId: string): File {
  return new File(getAudioDir(), `${storyId}.mp3`);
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

/** Bytes a base64 payload decodes to, or -1 if it isn't well-formed base64. */
function base64ByteLength(b64: string): number {
  if (b64.length === 0 || b64.length % 4 !== 0) return -1;
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return (b64.length / 4) * 3 - padding;
}

/** MPEG-1/2/2.5 Layer III bitrate tables, indexed by the header's bitrate bits. */
const MPEG1_L3_BITRATES = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
];
const MPEG2_L3_BITRATES = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
];
const MPEG_SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000], // MPEG-1
  2: [22050, 24000, 16000], // MPEG-2
  0: [11025, 12000, 8000], // MPEG-2.5
};

/**
 * Byte length of the leading non-audio prefix: an ID3v2 tag plus, crucially, a
 * Xing/Info seek header.
 *
 * ElevenLabs prefixes each mp3 with an `Info` frame declaring the frame and byte
 * count of *that* response. Appending more audio does not update those fields,
 * so a player that trusts the header (ExoPlayer does) believes the file ends
 * where the first chunk ended and clamps every later seek to the end — silence
 * for every sentence past chunk one. Dropped from every chunk including the
 * first, leaving a pure CBR stream that players seek by size/bitrate.
 */
function readNonAudioPrefix(handle: FileHandle): number {
  handle.offset = 0;
  const head = handle.readBytes(10);
  if (head.length < 10) return 0;

  let prefix = 0;
  // "ID3"
  if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    prefix =
      10 +
      (((head[6] & 0x7f) << 21) |
        ((head[7] & 0x7f) << 14) |
        ((head[8] & 0x7f) << 7) |
        (head[9] & 0x7f));
  }

  handle.offset = prefix;
  const frame = handle.readBytes(1024);
  if (frame.length < 4) return prefix;
  if (frame[0] !== 0xff || (frame[1] & 0xe0) !== 0xe0) return prefix;

  const version = (frame[1] >> 3) & 0x03;
  const layer = (frame[1] >> 1) & 0x03;
  const bitrateIndex = (frame[2] >> 4) & 0x0f;
  const rateIndex = (frame[2] >> 2) & 0x03;
  const padding = (frame[2] >> 1) & 0x01;
  // Layer III only, and neither field may hold its reserved value.
  if (version === 1 || layer !== 1) return prefix;
  if (bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) {
    return prefix;
  }

  const mpeg1 = version === 3;
  const bitrate =
    (mpeg1 ? MPEG1_L3_BITRATES : MPEG2_L3_BITRATES)[bitrateIndex] * 1000;
  const sampleRate = MPEG_SAMPLE_RATES[version]?.[rateIndex];
  if (!bitrate || !sampleRate) return prefix;

  const samples = mpeg1 ? 1152 : 576;
  const frameLength =
    Math.floor((samples / 8) * (bitrate / sampleRate)) + padding;
  if (frameLength < 4 || frameLength > frame.length) return prefix;

  // "Xing" or "Info" anywhere inside that first frame.
  const XING = [0x58, 0x69, 0x6e, 0x67];
  const INFO = [0x49, 0x6e, 0x66, 0x6f];
  for (let i = 4; i + 4 <= frameLength; i++) {
    const matches = (tag: number[]) => tag.every((b, k) => frame[i + k] === b);
    if (matches(XING) || matches(INFO)) return prefix + frameLength;
  }
  return prefix;
}

/**
 * Append one chunk's mp3 to the story file and return the seconds of audio it
 * added. The API hands back base64, so it goes to a scratch file first — that
 * decodes natively instead of materializing megabytes of bytes in JS.
 *
 * Both writes are checked against the file's real size on disk. A partial write
 * is invisible now but fatal at playback: the timestamps still describe the
 * whole story while the audio stops early, so every sentence past the cut seeks
 * beyond end-of-file and plays nothing.
 *
 * Duration comes from the byte count rather than the chunk's own alignment: the
 * alignment stops at the last spoken character while the file may carry trailing
 * silence, and using it would drift every later chunk early.
 */
function appendChunkAudio(
  file: File,
  storyId: string,
  index: number,
  audioBase64: string,
): number {
  const scratch = new File(getAudioDir(), `${storyId}.part${index}.tmp`);
  try {
    if (scratch.exists) scratch.delete();
    scratch.create();
    scratch.write(audioBase64, { encoding: "base64" });

    const scratchBytes = scratch.size;
    const expected = base64ByteLength(audioBase64);
    if (expected >= 0 && scratchBytes !== expected) {
      throw new Error(
        `Audio part ${index + 1} only wrote ${scratchBytes} of ${expected} bytes to disk, so the audio is incomplete. This is a device storage problem, not an ElevenLabs one — check free space and try again.`,
      );
    }

    const src = scratch.open();
    try {
      const skip = readNonAudioPrefix(src);
      const sizeBefore = file.size;
      const target = file.open();
      try {
        // Position explicitly rather than trusting the handle to be at the end.
        target.offset = sizeBefore;
        src.offset = skip;
        for (;;) {
          const bytes = src.readBytes(COPY_BUFFER_BYTES);
          if (bytes.length === 0) break;
          target.writeBytes(bytes);
        }
      } finally {
        target.close();
      }

      const appended = file.size - sizeBefore;
      const shouldHaveAppended = scratchBytes - skip;
      if (appended !== shouldHaveAppended) {
        throw new Error(
          `Audio part ${index + 1} appended ${appended} of ${shouldHaveAppended} bytes to the story file, so later sentences would play nothing.`,
        );
      }
      // Everything appended is audio frames, so bytes map straight to time.
      return (appended * 8) / MP3_BITS_PER_SECOND;
    } finally {
      src.close();
    }
  } finally {
    try {
      if (scratch.exists) scratch.delete();
    } catch (e) {
      console.warn("Failed to clean up audio scratch file", storyId, index, e);
    }
  }
}

async function requestChunk(
  apiKey: string,
  voiceId: string,
  text: string,
): Promise<ElevenLabs.AudioWithTimestampsResponse> {
  // Our own signal, not the SDK's `timeoutInSeconds`: the SDK clears its timer
  // once the response headers land, so a stall while streaming the (large)
  // base64 body would escape it. `timeoutInSeconds` is still set so it doesn't
  // cut in at its 240s default before we do.
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await getClient(apiKey).convertWithTimestamps(
      voiceId,
      {
        text,
        modelId: MODEL_ID,
        languageCode: LANGUAGE_CODE,
        outputFormat: OUTPUT_FORMAT,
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
        `ElevenLabs call timed out after ${Math.round(REQUEST_TIMEOUT_MS / 1000)}s — check your network and try again.`,
      );
    }
    // The SDK wraps transport failures in ElevenLabsError too, so the status
    // code is what separates "the API said no" from "we never got there".
    if (e instanceof ElevenLabsError && e.statusCode != null) {
      throw new Error(
        `ElevenLabs API error (${e.statusCode}): ${readErrorBody(e.body) ?? e.message}`,
      );
    }
    throw new Error(`Network error calling ElevenLabs: ${e?.message ?? e}`);
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Generate ElevenLabs audio for a story/chapter and derive per-sentence
 * start/end timestamps from the returned character-level alignment.
 *
 * Long stories go out as overlapping chunks (see `buildChunks`) whose audio is
 * concatenated into one mp3, so the rest of the app still sees a single file
 * with a single timeline. The overlap is voiced twice and one rendition goes
 * unreferenced — cutting it out would mean editing mp3 frames, and playback
 * seeks per sentence so it is never heard.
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

  const chunks = buildChunks(sentences);
  const timestamps = new Array<SentenceAudioRange>(sentences.length);

  const file = getAudioFile(storyId);
  if (file.exists) file.delete();
  file.create();

  let offsetSeconds = 0;
  try {
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const { text, ranges } = buildChunkText(sentences, chunk);
      const report = (phase: AudioGenerationProgress["phase"]) =>
        onProgress?.({ phase, chunkIndex: i + 1, chunkCount: chunks.length });

      report("request");
      const payload = await requestChunk(trimmedKey, trimmedVoice, text);

      report("parse");
      if (!payload.audioBase64 || typeof payload.audioBase64 !== "string") {
        throw new Error("ElevenLabs response missing audio data.");
      }
      const spans = deriveTimestamps(pickAlignment(payload, text), ranges);

      report("write");
      const chunkSeconds = appendChunkAudio(
        file,
        storyId,
        i,
        payload.audioBase64,
      );
      assertUsableTimestamps(spans, chunkSeconds);

      for (let s = chunk.keepStart; s < chunk.keepEnd; s++) {
        const span = spans[s - chunk.start];
        timestamps[s] = {
          startSeconds: offsetSeconds + span.startSeconds,
          endSeconds: offsetSeconds + span.endSeconds,
        };
      }
      offsetSeconds += chunkSeconds;
    }

    const missing = timestamps.findIndex((t) => t == null);
    if (missing !== -1) {
      throw new Error(
        `Internal error: sentence ${missing + 1} was not covered by any audio chunk.`,
      );
    }
  } catch (e) {
    // Never leave a half-written mp3 behind: it would play as a truncated story
    // rather than falling back to TTS.
    try {
      if (file.exists) file.delete();
    } catch {
      // best effort
    }
    throw e;
  }

  return {
    storyId,
    audioPath: file.uri,
    durationSeconds: offsetSeconds,
    sentenceTimestamps: timestamps,
    voiceId: trimmedVoice,
    createdAt: Date.now(),
  };
}
