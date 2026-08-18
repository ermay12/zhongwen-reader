/**
 * Bounds and labels for the reading controls that the Settings screen and the
 * in-reader options sheet both expose. Kept here so the two surfaces can never
 * drift to different limits or wording.
 */

export const RATE_MIN = 0.1;
export const RATE_MAX = 1.0;
export const RATE_STEP = 0.05;

export const FONT_MIN = 12;
export const FONT_MAX = 32;
export const FONT_STEP = 2;

export const FAMILIAR_MIN = 0;
export const FAMILIAR_MAX = 20;
export const FAMILIAR_STEP = 1;

/** Playback rate carries float error across steps; snap it to 2 decimals. */
export function roundRate(value: number): number {
  return Math.round(value * 100) / 100;
}

export function rateLabel(rate: number): string {
  if (rate <= 0.15) return 'Very Slow';
  if (rate <= 0.35) return 'Slow';
  if (rate <= 0.55) return 'Normal';
  if (rate <= 0.8) return 'Fast';
  return 'Very Fast';
}

/** Apply one step, or return null when it would leave the allowed range. */
export function step(
  value: number,
  delta: number,
  min: number,
  max: number,
): number | null {
  const next = roundRate(value + delta);
  if (next < min || next > max) return null;
  return next;
}
