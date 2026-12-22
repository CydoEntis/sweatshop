/**
 * How loud the boss was while talking, from the microphone's level over time. Pure: the recorder
 * feeds it numbers, the composer decides what to do with the verdict.
 */

/** RMS level (0–1) of a 20 ms slice of samples. */
export function rms(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}

/** Louder than this is yelling, with the microphone's own gain control off. */
export const SHOUT_RMS = 0.2;
/** Quieter than this is silence between words, left out of the share below. */
export const SPEECH_RMS = 0.02;
/** A shouted order has at least this share of its speech above SHOUT_RMS. */
const SHOUTED_SHARE = 0.3;

type Loudness = { peak: number; shouted: boolean };

/** Peak level, and whether enough of the speech was yelled to count as a shouted order. */
export function loudness(levels: readonly number[]): Loudness {
  const speech = levels.filter((l) => l >= SPEECH_RMS);
  const peak = levels.reduce((m, l) => Math.max(m, l), 0);
  const loud = speech.filter((l) => l >= SHOUT_RMS).length;
  return { peak, shouted: speech.length > 0 && loud / speech.length >= SHOUTED_SHARE };
}

const MAX_SHOUT_POINTS = 4;
const RMS_PER_POINT = 0.1;

/** Heat points for one slice of audio: nothing for talking, more the louder the yell. */
export function shoutPoints(level: number): number {
  if (level < SHOUT_RMS) return 0;
  return Math.min(MAX_SHOUT_POINTS, 1 + Math.floor((level - SHOUT_RMS) / RMS_PER_POINT));
}

/** What Whisper heard, cleaned up; in capitals when it was yelled. */
export function spoken(text: string, shouted: boolean): string {
  // Whisper fills silence with stock captions like "[BLANK_AUDIO]" or "(music)".
  const clean = text.replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  return shouted ? clean.toUpperCase() : clean;
}
