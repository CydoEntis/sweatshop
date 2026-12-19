import type { RageLevel } from "./types";

export const MAX_HEAT = 100;
/** Heat stays put this long after it rises, so a burst of prompts can stack up. */
const HOLD_MS = 2500;
const COOL_PER_SECOND = 3;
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

/** How much one prompt heats the floor: louder, angrier and bigger swarms run hotter. */
export function promptHeat(level: RageLevel, anger: number, swarm = 0): number {
  return level * 11 + anger * 18 + Math.min(swarm, 16) * 0.75;
}

export const STAGES = [
  { from: 0, name: "Cool" },
  { from: 20, name: "Warm" },
  { from: 45, name: "Hot" },
  { from: 70, name: "Scorching" },
  { from: 90, name: "Boiling" },
] as const;

export function stage(value: number) {
  return [...STAGES].reverse().find((s) => value >= s.from) ?? STAGES[0];
}
