/**
 * Writing words down while the boss is still talking. Whisper reads a stretch of speech at a time,
 * and reading the whole recording again every second would get slower the longer they talk. So
 * the recording is cut into pieces at pauses: a finished piece is written down once and kept, and
 * only the piece being spoken is read again. Pure: the hook feeds it levels, it says where to cut.
 */

import { SPEECH_RMS } from "./shout";

/** A piece isn't cut before this long, so Whisper has whole sentences to work with. */
export const PIECE_MIN_S = 12;
/** A piece with no pause in it is cut here anyway. */
export const PIECE_MAX_S = 25;
/** A pause this long, in seconds, is somewhere to cut without splitting a word. */
const PAUSE_S = 0.25;

/**
 * Where to end the piece that started at slice `from`, with `slicesPerSecond` slices a second:
 * the middle of the first pause after PIECE_MIN_S, or PIECE_MAX_S when there's been none.
 * Undefined while the piece can still grow.
 */
export function pieceEnd(levels: readonly number[], from: number, slicesPerSecond: number): number | undefined {
  const min = from + Math.round(PIECE_MIN_S * slicesPerSecond);
  const max = from + Math.round(PIECE_MAX_S * slicesPerSecond);
  const pause = Math.max(1, Math.round(PAUSE_S * slicesPerSecond));
  let quiet = 0;
  for (let i = min; i < Math.min(levels.length, max); i++) {
    quiet = (levels[i] ?? 0) < SPEECH_RMS ? quiet + 1 : 0;
    if (quiet >= pause) return i + 1 - Math.floor(pause / 2);
  }
  return levels.length >= max ? max : undefined;
}

/** Whether any of these slices is speech; silence alone makes Whisper invent words. */
export const heardSpeech = (levels: readonly number[], from: number, to: number) => levels.slice(from, to).some((l) => l >= SPEECH_RMS);

/** The pieces' words as one line. */
export const joinPieces = (pieces: readonly string[]) =>
  pieces
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" ");

/** The recent levels as bars for the meter: each bar the loudest of `per` slices, newest last. */
export function bars(levels: readonly number[], count: number, per: number): number[] {
  const out: number[] = [];
  const end = levels.length;
  for (let b = count - 1; b >= 0; b--) {
    const to = end - b * per;
    const from = to - per;
    let peak = 0;
    for (let i = Math.max(0, from); i < to; i++) peak = Math.max(peak, levels[i] ?? 0);
    out.push(to <= 0 ? 0 : peak);
  }
  return out;
}
