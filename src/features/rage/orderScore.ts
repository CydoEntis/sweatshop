import type { Mods, RageLevel } from "../../shared/types";
import { heatAfterOrder, levelForHeat, MAX_HEAT, messageLevel, messagePoints, readMessage, sendHeat, type Reading } from "./heat";
import { addedLines, swarmSize } from "./rage";
import { multiplier, nextStreak, orderBonuses, type Bonus } from "./score";

export const pointsOf = (items: readonly Bonus[]) => items.reduce((sum, b) => sum + b.points, 0);

export type OrderScore = {
  reading: Reading;
  level: RageLevel;
  /** The gauge once the order is sent. */
  heat: number;
  streak: number;
  mult: number;
  /** The mods the order goes out with: Max swarm asks for every helper there is. */
  mods: Mods;
  bonuses: Bonus[];
  total: number;
  added: string[];
};

/** How angry an order reads given the gauge and the streak before it, and what it scores. */
export function scoreOrder(
  order: { words: string; keys: readonly number[]; mods: Mods },
  before: { heat: number; streak: number; lastReplyAt: number },
  now: number,
): OrderScore {
  const reading = readMessage(order.words, order.keys);
  const points = messagePoints(reading);
  const level = Math.max(levelForHeat(Math.min(MAX_HEAT, before.heat + sendHeat(points))), messageLevel(points)) as RageLevel;
  const streak = nextStreak(before.streak, level, before.lastReplyAt, now);
  const mult = multiplier(streak);
  const mods = { ...order.mods, swarm: swarmSize(order.mods) };
  const bonuses = orderBonuses(level, reading, mods);
  return {
    reading,
    level,
    heat: heatAfterOrder(before.heat, points, level),
    streak,
    mult,
    mods,
    bonuses,
    total: pointsOf(bonuses) * mult,
    added: addedLines(level, mods),
  };
}
