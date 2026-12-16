import { Directory, File, FileHandle, Paths } from "expo-file-system";

import { SentenceAudioRange, StoryAudio } from "@/types/audio";
import { Sentence } from "@/types/story";
import { describeError, openRouterFetch, withRetry } from "./openRouter";

const MODEL_ID = "elevenlabs/eleven-v3";
/** OpenRouter's price for MODEL_ID. Only used for the estimate shown up front. */
const USD_PER_CHARACTER = 80 / 1_000_000;
const LANGUAGE_CODE = "zh";
const SENTENCE_SEPARATOR = "\n";
const REQUEST_TIMEOUT_MS = 1_000_000;
/**
 * The per-chunk time offsets are byte-derived, which needs a known CBR.
 * OpenRouter's "mp3" is 44.1 kHz / 128 kbps for ElevenLabs but has no way to pin
 * the bitrate, so `appendChunkAudio` checks it on every chunk.
 */
const OUTPUT_FORMAT = "mp3";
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

/** When each character of the request text is spoken, in order. */
interface Alignment {
  characters: string[];
  characterStartTimesSeconds: number[];
  characterEndTimesSeconds: number[];
}

interface ChunkSpeech {
  /** The mp3 in order, each piece separately base64-encoded. */
  audioBase64: string[];
  alignment: Alignment;
}

interface AudioChunk {
  /** Sentence range sent to the model, `[start, end)`. */
  start: number;
  end: number;
  /** Sentence range this chunk's rendition is the one we keep, `[keepStart, keepEnd)`. */
  keepStart: number;
  keepEnd: number;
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
 * Estimate what a generation will cost in US dollars. Billing is per character
 * sent and the overlap between chunks is sent twice, so this sums the chunks
 * rather than the story.
 */
export function estimateAudioCost(sentences: Sentence[]): number {
  const characters = buildChunks(sentences).reduce(
    (total, chunk) => total + buildChunkText(sentences, chunk).text.length,
    0,
  );
  return characters * USD_PER_CHARACTER;
}

function assertAlignmentMatches(alignment: Alignment, text: string): void {
  const got = alignment.characters.length;
  if (got === 0) {
    throw new Error("The narration came back without any timing data.");
  }
  if (got !== text.length) {
    throw new Error(
      `Alignment length (${got}) does not match input text length (${text.length}). Cannot map sentences.`,
    );
  }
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

function decodeBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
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

/** Bitrate and byte length of the mp3 frame starting at `frame[0]`, if it is one. */
function parseFrameHeader(
  frame: Uint8Array,
): { bitsPerSecond: number; frameLength: number } | null {
  if (frame.length < 4) return null;
  if (frame[0] !== 0xff || (frame[1] & 0xe0) !== 0xe0) return null;

  const version = (frame[1] >> 3) & 0x03;
  const layer = (frame[1] >> 1) & 0x03;
  const bitrateIndex = (frame[2] >> 4) & 0x0f;
  const rateIndex = (frame[2] >> 2) & 0x03;
  const padding = (frame[2] >> 1) & 0x01;
  // Layer III only, and neither field may hold its reserved value.
  if (version === 1 || layer !== 1) return null;
  if (bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;

  const mpeg1 = version === 3;
  const bitsPerSecond =
    (mpeg1 ? MPEG1_L3_BITRATES : MPEG2_L3_BITRATES)[bitrateIndex] * 1000;
  const sampleRate = MPEG_SAMPLE_RATES[version]?.[rateIndex];
  if (!bitsPerSecond || !sampleRate) return null;

  const samples = mpeg1 ? 1152 : 576;
  const frameLength =
    Math.floor((samples / 8) * (bitsPerSecond / sampleRate)) + padding;
  return { bitsPerSecond, frameLength };
}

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
  const header = parseFrameHeader(frame);
  if (!header) return prefix;
  const { frameLength } = header;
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
 * added. The pieces go to a scratch file first, so the chunk's own prefix can be
 * dropped and its size checked before it touches the story file.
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
  audioBase64: string[],
): number {
  const scratch = new File(getAudioDir(), `${storyId}.part${index}.tmp`);
  try {
    if (scratch.exists) scratch.delete();
    scratch.create();
    let expected = 0;
    const out = scratch.open();
    try {
      // Decoded one piece at a time: each carries its own padding, so joining
      // the base64 text first would corrupt everything after the first join.
      for (const piece of audioBase64) {
        const bytes = decodeBase64(piece);
        out.writeBytes(bytes);
        expected += bytes.length;
      }
    } finally {
      out.close();
    }

    const scratchBytes = scratch.size;
    if (scratchBytes !== expected) {
      throw new Error(
        `Audio part ${index + 1} only wrote ${scratchBytes} of ${expected} bytes to disk, so the audio is incomplete. This is a device storage problem, not a network one — check free space and try again.`,
      );
    }

    const src = scratch.open();
    try {
      const skip = readNonAudioPrefix(src);
      src.offset = skip;
      const bitrate = parseFrameHeader(src.readBytes(4))?.bitsPerSecond;
      if (bitrate !== MP3_BITS_PER_SECOND) {
        throw new Error(
          `The narration came back as ${bitrate ? `${bitrate / 1000} kbps` : "unrecognized"} audio instead of ${MP3_BITS_PER_SECOND / 1000} kbps mp3, so sentence timings would be wrong.`,
        );
      }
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

type SpeechEvent =
  | { type: "speech.audio.delta"; audio: string }
  | {
      type: "speech.timestamps.delta";
      characters?: { text: string; start: number; end: number }[];
    }
  | { type: "speech.audio.done" }
  | { type: "error"; error?: { message?: string; code?: number } };

/** Collect a finished `stream_format: "sse"` body into audio plus alignment. */
export function parseSpeechStream(body: string): ChunkSpeech {
  const audioBase64: string[] = [];
  const alignment: Alignment = {
    characters: [],
    characterStartTimesSeconds: [],
    characterEndTimesSeconds: [],
  };
  let finished = false;

  for (const line of body.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    let event: SpeechEvent;
    try {
      event = JSON.parse(data) as SpeechEvent;
    } catch {
      break; // the connection dropped mid-line; reported as unfinished below
    }
    switch (event.type) {
      case "speech.audio.delta":
        if (event.audio) audioBase64.push(event.audio);
        break;
      case "speech.timestamps.delta":
        for (const c of event.characters ?? []) {
          alignment.characters.push(c.text);
          alignment.characterStartTimesSeconds.push(c.start);
          alignment.characterEndTimesSeconds.push(c.end);
        }
        break;
      case "speech.audio.done":
        finished = true;
        break;
      case "error":
        throw new Error(
          describeError(event.error?.code ?? 502, event.error, MODEL_ID),
        );
    }
  }

  if (!finished) {
    throw new Error("The narration was cut off partway. Try again.");
  }
  if (audioBase64.length === 0) {
    throw new Error("The narration came back without any audio.");
  }
  return { audioBase64, alignment };
}

/**
 * Asks for an event stream even though the body is only read once it is whole.
 * A full chunk takes over a minute to voice; the plain timed response sends
 * nothing at all until then, long enough for a gateway to give up on it, and is
 * capped at 10 MiB. The stream starts within a second and has no cap.
 *
 * Retrying is safe for the same reason: a failing status code arrives before
 * any speech has been produced, so nothing is paid for twice.
 */
async function requestChunk(
  apiKey: string,
  voiceId: string,
  text: string,
): Promise<ChunkSpeech> {
  const body = await withRetry(() =>
    openRouterFetch({
      apiKey,
      path: "/audio/speech",
      timeoutMs: REQUEST_TIMEOUT_MS,
      body: {
        model: MODEL_ID,
        input: text,
        voice: voiceId,
        response_format: OUTPUT_FORMAT,
        stream_format: "sse",
        timestamp_granularities: ["character"],
        provider: { options: { elevenlabs: { language_code: LANGUAGE_CODE } } },
      },
    }),
  );
  return parseSpeechStream(body);
}

/**
 * Generate narration for a story/chapter and derive per-sentence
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
      "Set your OpenRouter API key in Settings to generate audio.",
    );
  }
  const trimmedVoice = voiceId.trim();
  if (!trimmedVoice) {
    throw new Error("Set a narration voice ID in Settings.");
  }
  if (sentences.length === 0) {
    throw new Error("Cannot generate audio for an empty story.");
  }

  const chunks = buildChunks(sentences);
  const timestamps = new Array<SentenceAudioRange>(sentences.length);

  // Built beside the story's current mp3 and swapped in at the end, so a failed
  // regeneration (bad key, no credit, no network) leaves the old audio playable.
  const file = new File(getAudioDir(), `${storyId}.new.mp3`);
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
      const speech = await requestChunk(trimmedKey, trimmedVoice, text);

      report("parse");
      assertAlignmentMatches(speech.alignment, text);
      const spans = deriveTimestamps(speech.alignment, ranges);

      report("write");
      const chunkSeconds = appendChunkAudio(
        file,
        storyId,
        i,
        speech.audioBase64,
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

    const finished = getAudioFile(storyId);
    if (finished.exists) finished.delete();
    file.move(finished);
  } catch (e) {
    try {
      if (file.exists) file.delete();
    } catch {
      // best effort
    }
    throw e;
  }

  return {
    storyId,
    audioPath: getAudioFileUri(storyId),
    durationSeconds: offsetSeconds,
    sentenceTimestamps: timestamps,
    voiceId: trimmedVoice,
    createdAt: Date.now(),
  };
}
