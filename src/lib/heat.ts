import type { RageLevel } from "./types";

export const MAX_HEAT = 100;
/** Heat stays put this long after it rises, so a burst of prompts can stack up. */
const HOLD_MS = 3000;
const COOL_PER_SECOND = 2.5;
/** Where the gauge settles after it blows its top. */
export const VENT_TO = 35;

/** Heat as it was at a moment; how hot it is now follows from how long it has cooled since. */
export type Heat = { value: number; at: number };

export const COLD: Heat = { value: 0, at: 0 };

export function heatNow(heat: Heat, now: number): number {
  const cooling = Math.max(0, now - heat.at - HOLD_MS) / 1000;
  return Math.max(0, heat.value - cooling * COOL_PER_SECOND);
}

export function addHeat(heat: Heat, amount: number, now: number): Heat {
  return { value: Math.min(MAX_HEAT, heatNow(heat, now) + amount), at: now };
}

export const isBoiling = (heat: Heat, now: number) => heatNow(heat, now) >= MAX_HEAT;

/**
 * Each key typed in anger heats the floor by up to this much, so rage builds while you type.
 * About 40 furious keys take a calm floor to Livid.
 */
export const HEAT_PER_ANGRY_KEY = 1.3;

/** Sending adds more: angrier orders and bigger swarms run hotter. */
export function promptHeat(anger: number, swarm = 0, megaCook = false): number {
  return anger * 22 + Math.min(swarm, 16) * 0.75 + (megaCook ? 5 : 0);
}

/** Where each level of the rage scale starts on the heat gauge. */
export const LEVEL_FROM: Record<RageLevel, number> = { 0: 0, 1: 25, 2: 50, 3: 75 };

export function levelForHeat(value: number): RageLevel {
  if (value >= LEVEL_FROM[3]) return 3;
  if (value >= LEVEL_FROM[2]) return 2;
  if (value >= LEVEL_FROM[1]) return 1;
  return 0;
}
