import { Directory, File, Paths } from 'expo-file-system';
import { Sentence } from '@/types/story';
import { SentenceAudioRange, StoryAudio } from '@/types/audio';

const ELEVENLABS_BASE = 'https://api.elevenlabs.io/v1/text-to-speech';
const MODEL_ID = 'eleven_multilingual_v2';
const SENTENCE_SEPARATOR = '\n';
const REQUEST_TIMEOUT_MS = 300_000;

export interface AudioGenerationProgress {
  phase: 'request' | 'parse' | 'write';
}

interface ElevenLabsAlignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

interface ElevenLabsResponse {
  audio_base64: string;
  alignment: ElevenLabsAlignment | null;
  normalized_alignment?: ElevenLabsAlignment | null;
}

interface ElevenLabsErrorBody {
  detail?: { status?: string; message?: string } | string;
}

/**
 * Estimate the ElevenLabs character credits a generation call will consume.
 * `eleven_multilingual_v2` charges 1 credit per character of the request text,
 * so this is just the length of the exact string we'll send.
 */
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
  return { fullText: parts.join(''), ranges };
}

function pickAlignment(payload: ElevenLabsResponse): ElevenLabsAlignment {
  const a = payload.alignment ?? payload.normalized_alignment;
  if (!a) throw new Error('ElevenLabs response missing alignment data.');
  if (
    !Array.isArray(a.characters) ||
    !Array.isArray(a.character_start_times_seconds) ||
    !Array.isArray(a.character_end_times_seconds)
  ) {
    throw new Error('ElevenLabs alignment payload is malformed.');
  }
  if (
    a.characters.length !== a.character_start_times_seconds.length ||
    a.characters.length !== a.character_end_times_seconds.length
  ) {
    throw new Error('ElevenLabs alignment arrays have mismatched lengths.');
  }
  return a;
}

function deriveTimestamps(
  alignment: ElevenLabsAlignment,
  fullText: string,
  ranges: { start: number; end: number }[],
): SentenceAudioRange[] {
  if (alignment.characters.length !== fullText.length) {
    throw new Error(
      `Alignment length (${alignment.characters.length}) does not match input text length (${fullText.length}). Cannot map sentences.`,
    );
  }
  const result: SentenceAudioRange[] = [];
  for (const r of ranges) {
    if (r.start >= r.end) {
      throw new Error('Empty sentence range while extracting timestamps.');
    }
    const startSeconds = alignment.character_start_times_seconds[r.start];
    const endSeconds = alignment.character_end_times_seconds[r.end - 1];
    if (
      typeof startSeconds !== 'number' ||
      typeof endSeconds !== 'number' ||
      !Number.isFinite(startSeconds) ||
      !Number.isFinite(endSeconds)
    ) {
      throw new Error('Alignment returned non-numeric timestamps.');
    }
    result.push({ startSeconds, endSeconds });
  }
  return result;
}

function readErrorBody(text: string, status: number): string {
  try {
    const parsed = JSON.parse(text) as ElevenLabsErrorBody;
    if (parsed?.detail) {
      if (typeof parsed.detail === 'string') return parsed.detail;
      if (parsed.detail.message) return parsed.detail.message;
      if (parsed.detail.status) return parsed.detail.status;
    }
  } catch {
    // not JSON
  }
  return text || `HTTP ${status}`;
}

function getAudioFile(storyId: string): File {
  const dir = new Directory(Paths.document, 'audio');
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
      console.warn('Failed to delete audio file', storyId, e);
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
    throw new Error('Set your ElevenLabs API key in Settings to generate audio.');
  }
  const trimmedVoice = voiceId.trim();
  if (!trimmedVoice) {
    throw new Error('Set an ElevenLabs voice ID in Settings.');
  }
  if (sentences.length === 0) {
    throw new Error('Cannot generate audio for an empty story.');
  }

  const { fullText, ranges } = buildFullText(sentences);

  onProgress?.({ phase: 'request' });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  let bodyText: string;
  try {
    response = await fetch(
      `${ELEVENLABS_BASE}/${encodeURIComponent(trimmedVoice)}/with-timestamps`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': trimmedKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          text: fullText,
          model_id: MODEL_ID,
        }),
        signal: controller.signal,
      },
    );
    // Read the body inside the guarded window — the response resolves as soon
    // as the headers land, so a stall while streaming the (large) mp3 payload
    // would otherwise escape the timeout entirely.
    bodyText = await response.text();
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      throw new Error(
        `ElevenLabs call timed out after ${Math.round(REQUEST_TIMEOUT_MS / 1000)}s — check your network, or generate audio for a shorter story.`,
      );
    }
    throw new Error(`Network error calling ElevenLabs: ${e?.message ?? e}`);
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new Error(
      `ElevenLabs API error (${response.status}): ${readErrorBody(bodyText, response.status)}`,
    );
  }

  onProgress?.({ phase: 'parse' });
  let payload: ElevenLabsResponse;
  try {
    payload = JSON.parse(bodyText) as ElevenLabsResponse;
  } catch (e: any) {
    throw new Error(`ElevenLabs returned non-JSON: ${e?.message ?? e}`);
  }

  if (!payload.audio_base64 || typeof payload.audio_base64 !== 'string') {
    throw new Error('ElevenLabs response missing audio data.');
  }
  const alignment = pickAlignment(payload);
  const sentenceTimestamps = deriveTimestamps(alignment, fullText, ranges);
  const durationSeconds =
    alignment.character_end_times_seconds[
      alignment.character_end_times_seconds.length - 1
    ] ?? sentenceTimestamps[sentenceTimestamps.length - 1].endSeconds;

  onProgress?.({ phase: 'write' });
  const file = getAudioFile(storyId);
  if (file.exists) file.delete();
  file.create();
  file.write(payload.audio_base64, { encoding: 'base64' });

  return {
    storyId,
    audioPath: file.uri,
    durationSeconds,
    sentenceTimestamps,
    voiceId: trimmedVoice,
    createdAt: Date.now(),
  };
}
