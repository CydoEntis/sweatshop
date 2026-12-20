import type { RageLevel } from "../../shared/types";

export const MAX_HEAT = 100;
/** The gauge drops this much every tick, unless the boss typed in the last COOL_AFTER_MS. */
const COOL_PER_TICK = 0.4;
export const TICK_MS = 200;
export const COOL_AFTER_MS = 2000;
/** Where the gauge settles after it blows its top, and how long the blow-off takes. */
export const VENT_TO = 33;
export const VENT_AFTER_MS = 900;
/** Firing the foreman is hot work. */
export const FIRE_HEAT = 20;

/** Where each level starts on the gauge. */
const LEVEL_FROM = [0, 25, 50, 75] as const;

export const levelForHeat = (heat: number): RageLevel => (heat < LEVEL_FROM[1] ? 0 : heat < LEVEL_FROM[2] ? 1 : heat < LEVEL_FROM[3] ? 2 : 3);

export function cool(heat: number, now: number, lastTypedAt: number): number {
  if (now - lastTypedAt < COOL_AFTER_MS) return heat;
  return Math.max(0, heat - COOL_PER_TICK);
}

/** Below this many letters, a capitalised word is just a word. */
const MIN_LETTERS_FOR_CAPS = 4;
const CAPS_SHARE = 0.6;
/** Keys under this far apart count as furious. */
const FAST_KEY_MS = 60;
const FURIOUS_KPS = 7;
const FURIOUS_MIN_KEYS = 8;
/** Heat a single key can add, however angry. */
const MAX_KEY_POINTS = 2;
const HEAT_PER_KEY_POINT = 0.8;

/**
 * How angry one key press is: a capital, a bang, a key hit fast, a letter held for effect.
 * `before` is the draft as it was before this key.
 */
export function keyAnger(key: string, before: string, msSinceLastKey: number): number {
  let points = 0;
  if (/^\p{Lu}$/u.test(key)) points += 1;
  if (key === "!") points += 2;
  if (msSinceLastKey < FAST_KEY_MS) points += 1;
  if (key.length === 1 && before.length >= 3 && before.endsWith(key.repeat(3))) points += 1;
  return points;
}

export const keyHeat = (points: number) => Math.min(points, MAX_KEY_POINTS) * HEAT_PER_KEY_POINT;

export type Reading = {
  capsy: boolean;
  bangs: number;
  stretched: boolean;
  furious: boolean;
  words: number;
};

/** What a whole message says about the mood it was typed in; `keys` are key press times. */
export function readMessage(text: string, keys: readonly number[]): Reading {
  const letters = [...text].filter((c) => c.toLowerCase() !== c.toUpperCase());
  const caps = letters.filter((c) => c === c.toUpperCase()).length;
  const first = keys[0];
  const last = keys.at(-1);
  const span = keys.length >= FURIOUS_MIN_KEYS && first !== undefined && last !== undefined ? (last - first) / 1000 : 0;
  return {
    capsy: letters.length >= MIN_LETTERS_FOR_CAPS && caps / letters.length > CAPS_SHARE,
    bangs: (text.match(/!/g) ?? []).length,
    stretched: /(\p{L})\1{3,}/u.test(text),
    furious: span > 0 && (keys.length - 1) / span >= FURIOUS_KPS,
    words: text.trim().split(/\s+/).filter(Boolean).length,
  };
}

/** 0 to 6: how loud the message reads on its own. */
export function messagePoints(r: Reading): number {
  return (r.capsy ? 2 : 0) + (r.bangs >= 3 ? 2 : r.bangs >= 1 ? 1 : 0) + (r.stretched ? 1 : 0) + (r.furious ? 1 : 0);
}

/** The level a message reads at by itself, whatever the gauge says. */
export const messageLevel = (points: number): RageLevel => (points >= 5 ? 3 : points >= 3 ? 2 : points >= 1 ? 1 : 0);

/** Heat a sent order adds. */
export const sendHeat = (points: number) => [2, 5, 10, 18][messageLevel(points)] ?? 2;

/** How far into its level a loud order leaves the gauge, so the floor shows it for a few seconds. */
const LEVEL_MARGIN = 8;

/**
 * The gauge after an order: its own heat added, and at least into the level the order was
 * sent at, so an UNHINGED order never leaves the floor looking calm.
 */
export function heatAfterOrder(heat: number, points: number, level: RageLevel): number {
  const floor = level > 0 ? LEVEL_FROM[level] + LEVEL_MARGIN : 0;
  return Math.min(MAX_HEAT, Math.max(heat + sendHeat(points), floor));
}
