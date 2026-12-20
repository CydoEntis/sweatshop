import { LEVELS, MIN_SWARM, swarmSize } from "./rage";
import type { Reading } from "./heat";
import type { Mods, RageLevel } from "../../shared/types";

export type Bonus = { label: string; points: number };

const SHORT_ORDER_WORDS = 8;
const MAX_BANGS_COUNTED = 10;

/** Points for one order, itemised so each bonus can pop up on its own. */
export function orderBonuses(level: RageLevel, reading: Reading, mods: Mods): Bonus[] {
  const swarm = swarmSize(mods);
  const bonuses: (Bonus | false)[] = [
    { label: LEVELS[level].bonus, points: LEVELS[level].points },
    reading.capsy && { label: "Caps lock", points: 300 },
    reading.bangs >= 3 && { label: "!!!", points: Math.min(reading.bangs, MAX_BANGS_COUNTED) * 50 },
    reading.stretched && { label: "Stretched it", points: 200 },
    reading.furious && { label: "Furious typing", points: 250 },
    reading.words > 0 && reading.words <= SHORT_ORDER_WORDS && { label: "No essays", points: 150 },
    swarm >= MIN_SWARM && { label: `${mods.max ? "Max swarm" : "Swarm"} ×${swarm}`, points: 60 * swarm },
    mods.mega && { label: "Mega cook", points: 300 },
    mods.cook && { label: "Let it cook", points: 150 },
    mods.overtime && { label: "Overtime", points: 200 },
  ];
  return bonuses.filter((b): b is Bonus => Boolean(b));
}

export const POINTS = {
  shutUp: 500,
  silenced: 50,
  slip: 300,
  promote: 800,
  scrap: 400,
  fire: 1500,
  boil: 5000,
} as const;

/** An angry order this soon after the foreman's last reply keeps the streak going. */
export const STREAK_WINDOW_MS = 20_000;
const MAX_MULT = 8;

/** Only Livid and UNHINGED orders build a streak; a calm one breaks it. */
export const STREAK_FROM: RageLevel = 2;

export function nextStreak(streak: number, level: RageLevel, lastReplyAt: number, now: number): number {
  if (level < STREAK_FROM) return 0;
  const inWindow = lastReplyAt > 0 && now - lastReplyAt < STREAK_WINDOW_MS;
  return inWindow || streak === 0 ? streak + 1 : 1;
}

export const multiplier = (streak: number) => Math.max(1, Math.min(MAX_MULT, streak));

const RANKS = [
  { from: 0, name: "Mildly peeved" },
  { from: 2_000, name: "Visibly annoyed" },
  { from: 6_000, name: "Shift supervisor" },
  { from: 15_000, name: "Floor manager" },
  { from: 35_000, name: "Regional tyrant" },
  { from: 75_000, name: "Tyrant" },
  { from: 150_000, name: "Final boss" },
] as const;

export function rankFor(score: number) {
  const index = Math.max(0, RANKS.findLastIndex((r) => score >= r.from));
  const rank = RANKS[index] ?? RANKS[0];
  const next = RANKS[index + 1];
  const progress = next ? (score - rank.from) / (next.from - rank.from) : 1;
  return { level: index + 1, name: rank.name, next: next?.from, progress };
}
