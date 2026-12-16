/**
 * ElevenLabs stamps some sentences 100–200 ms late. Played back, the sentence
 * loses its first sound, and that sound turns up at the end of the one before.
 * The recording itself is fine, so this listens for the pause between the two
 * and moves the cut into it. Cuts that already sit in a pause are left alone.
 */
import { execFileSync } from 'node:child_process';

const SAMPLE_RATE = 16000;
const WINDOWS_PER_SECOND = 200;
/** How far below the level of normal speech counts as silence. */
const SILENCE_DROP_DB = 28;
/** Shorter gaps are inside words: the closure before a b, d, g, j or zh. */
const MIN_PAUSE_SECONDS = 0.1;
/** Looking further back could find the pause at a comma instead. */
const MAX_SHIFT_SECONDS = 0.4;
const LEAD_IN_SECONDS = 0.15;
/** The app keeps playing this long after a sentence's end; see useSentencePlayback. */
const PLAYBACK_TAIL_SECONDS = 0.08;

/** Loudness in dB of each 5 ms of the recording. */
function loudness(audioPath) {
  const pcm = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', audioPath, '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', '-'],
    { maxBuffer: 2 ** 30 },
  );
  const size = SAMPLE_RATE / WINDOWS_PER_SECOND;
  const levels = new Float64Array(Math.floor(pcm.length / 2 / size));
  for (let w = 0; w < levels.length; w++) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += pcm.readInt16LE((w * size + i) * 2) ** 2;
    levels[w] = 20 * Math.log10(Math.sqrt(sum / size) + 1);
  }
  return levels;
}

export function snapToPauses(audioPath, timestamps) {
  const levels = loudness(audioPath);
  const speech = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.8)];
  const silent = (w) => levels[w] < speech - SILENCE_DROP_DB;
  const toWindow = (seconds) => Math.round(seconds * WINDOWS_PER_SECOND);
  const result = timestamps.map((t) => ({ ...t }));
  let moved = 0;

  for (let i = 1; i < result.length; i++) {
    const previous = result[i - 1];
    const current = result[i];
    // Step back from the cut to where this sentence's first sound begins, then
    // to where the pause before it begins.
    const cut = toWindow(Math.max(current.startSeconds, previous.endSeconds + PLAYBACK_TAIL_SECONDS));
    const limit = toWindow(current.startSeconds - MAX_SHIFT_SECONDS);
    let onset = cut;
    let pauseStart = cut;
    for (;;) {
      while (onset > limit && !silent(onset - 1)) onset--;
      pauseStart = onset;
      while (pauseStart > 0 && silent(pauseStart - 1)) pauseStart--;
      if (onset <= limit || (onset - pauseStart) / WINDOWS_PER_SECOND >= MIN_PAUSE_SECONDS) break;
      onset = pauseStart;
    }
    if (onset <= limit || onset === cut) continue;

    const onsetSeconds = onset / WINDOWS_PER_SECOND;
    const pauseSeconds = pauseStart / WINDOWS_PER_SECOND;
    current.startSeconds = Math.min(
      current.startSeconds,
      Math.max(pauseSeconds, onsetSeconds - LEAD_IN_SECONDS),
    );
    previous.endSeconds = Math.min(
      previous.endSeconds,
      Math.max(pauseSeconds, onsetSeconds - PLAYBACK_TAIL_SECONDS - 0.01),
    );
    moved++;
  }
  return { timestamps: result, moved };
}
