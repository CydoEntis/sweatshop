import type { RageLevel } from "./types";

/** Key presses older than this no longer count towards typing speed. */
export const SPEED_WINDOW_MS = 1500;
/** Keys a second that count as typing as fast as anyone can. */
const FURIOUS_KPS = 10;
/** Below this many letters, a capitalised word is just a word. */
const MIN_LETTERS_FOR_CAPS = 4;

/** Keys a second over the last window, from the times keys were pressed. */
export function keysPerSecond(pressedAt: readonly number[], now: number): number {
  const recent = pressedAt.filter((t) => now - t <= SPEED_WINDOW_MS);
  return (recent.length * 1000) / SPEED_WINDOW_MS;
}

/** Share of cased letters that are capitals, or 0 when there are too few letters to tell. */
export function capsRatio(text: string): number {
  const letters = [...text].filter((c) => c.toLowerCase() !== c.toUpperCase());
  if (letters.length < MIN_LETTERS_FOR_CAPS) return 0;
  return letters.filter((c) => c === c.toUpperCase()).length / letters.length;
}

export const exclamations = (text: string) => (text.match(/!/g) ?? []).length;

/** A letter held for effect: "WHYYYY", "nooooo". */
export const stretched = (text: string) => /(\p{L})\1{3,}/iu.test(text);

export type Typing = { text: string; kps: number; capsLock: boolean };

/** How angry the typing looks, from 0 (calm) to 1 (furious). */
export function typingAnger({ text, kps, capsLock }: Typing): number {
  const shouting = capsLock ? 1 : capsRatio(text);
  const anger =
    0.45 * shouting +
    0.3 * Math.min(kps / FURIOUS_KPS, 1) +
    0.15 * Math.min(exclamations(text) / 4, 1) +
    0.1 * (stretched(text) ? 1 : 0);
  return Math.min(1, Math.max(0, anger));
}

/** Anger above which typing visibly slams the composer. */
export const SLAM_FROM = 0.3;

/** The dial level the typing deserves; the auto dial only ever turns up to it. */
export function levelForAnger(anger: number): RageLevel {
  if (anger >= 0.75) return 3;
  if (anger >= 0.5) return 2;
  if (anger >= 0.3) return 1;
  return 0;
}
