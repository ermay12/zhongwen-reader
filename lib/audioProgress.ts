import { AudioGenerationProgress } from '@/lib/generateAudio';

/**
 * Status line for an in-flight audio generation, shared by every screen that
 * can start one so the wording can't drift between them.
 *
 * A long chapter goes out as several sequential requests, each minutes of
 * synthesis, so the part counter is the only thing that distinguishes "still
 * working" from "stuck". It is omitted for single-chunk stories, where there is
 * no progress to report.
 */
export function audioProgressLabel(p?: AudioGenerationProgress): string {
  if (!p) return 'Generating audio…';
  const phase =
    p.phase === 'request' ? 'Synthesizing' : p.phase === 'parse' ? 'Aligning' : 'Saving';
  return p.chunkCount > 1
    ? `${phase} audio — part ${p.chunkIndex} of ${p.chunkCount}…`
    : `${phase} audio…`;
}
