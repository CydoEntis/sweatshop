import { capsRatio, exclamations, stretched } from "./anger";
import type { RageLevel } from "./types";

/** A reply that finished this recently counts the next order as part of a combo. */
export const COMBO_WINDOW_MS = 20_000;
const MAX_MULTIPLIER = 4;
const SHORT_ORDER_WORDS = 12;
const FURIOUS_KPS = 8;

export type Bonus = { label: string; points: number };

export type PromptFacts = {
  level: RageLevel;
  text: string;
  capsLock: boolean;
  peakKps: number;
  swarm?: number;
  megaCook: boolean;
  combo: number;
};

export const LEVEL_POINTS: Record<RageLevel, Bonus> = {
  0: { label: "Asked nicely", points: 10 },
  1: { label: "Stern", points: 100 },
  2: { label: "Livid", points: 250 },
  3: { label: "Unhinged", points: 500 },
};

export const EVENT_POINTS = {
  shutUp: { label: "Shut up bonus", points: 200 },
  fire: { label: "Foreman fired", points: 500 },
  dismiss: { label: "Pink slip", points: 100 },
  promote: { label: "Promotion", points: 150 },
  boil: { label: "Boiling point", points: 1000 },
} as const satisfies Record<string, Bonus>;

export const multiplierFor = (combo: number) => Math.min(MAX_MULTIPLIER, 1 + 0.5 * (Math.max(1, combo) - 1));

/** Points for one order, itemised so each bonus can pop up on its own. */
export function scorePrompt(facts: PromptFacts): { bonuses: Bonus[]; multiplier: number; total: number } {
  const words = facts.text.trim().split(/\s+/).filter(Boolean).length;
  const bonuses: (Bonus | false)[] = [
    LEVEL_POINTS[facts.level],
    (facts.capsLock || capsRatio(facts.text) > 0.6) && { label: "Caps lock", points: 250 },
    exclamations(facts.text) > 0 && { label: "!".repeat(Math.min(exclamations(facts.text), 5)), points: Math.min(exclamations(facts.text), 5) * 40 },
    stretched(facts.text) && { label: "Stretched it", points: 80 },
    facts.peakKps >= FURIOUS_KPS && { label: "Furious typing", points: 150 },
    words > 0 && words <= SHORT_ORDER_WORDS && facts.level > 0 && { label: "No essays", points: 100 },
    Boolean(facts.swarm && facts.swarm > 1) && { label: `Swarm ×${facts.swarm}`, points: (facts.swarm ?? 0) * 25 },
    facts.megaCook && { label: "Mega cook", points: 150 },
  ];
  const kept = bonuses.filter((b): b is Bonus => Boolean(b));
  const multiplier = multiplierFor(facts.combo);
  const total = Math.round(kept.reduce((sum, b) => sum + b.points, 0) * multiplier);
  return { bonuses: kept, multiplier, total };
}

/** The combo the next order lands in: it grows while orders follow replies quickly. */
export function nextCombo(combo: number, lastReplyAt: number | undefined, now: number): number {
  return lastReplyAt !== undefined && now - lastReplyAt <= COMBO_WINDOW_MS ? combo + 1 : 1;
}

export const RANKS = [
  { from: 0, name: "Mildly peeved" },
  { from: 1_000, name: "Visibly annoyed" },
  { from: 3_000, name: "Shift supervisor" },
  { from: 7_500, name: "Floor manager" },
  { from: 15_000, name: "Regional tyrant" },
  { from: 30_000, name: "Tyrant" },
  { from: 60_000, name: "Final boss" },
] as const;

export function rankFor(score: number) {
  const index = RANKS.findLastIndex((r) => score >= r.from);
  const rank = RANKS[Math.max(0, index)]!;
  const next = RANKS[index + 1];
  const progress = next ? (score - rank.from) / (next.from - rank.from) : 1;
  return { name: rank.name, next: next?.from, progress };
}
