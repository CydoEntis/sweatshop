import type { EffectsLevel } from "../shared/types";

/** No plan runs longer than this; with the moment the saves take to read, the launch is gone by about 2.2 s at the top level. */
export const LAUNCH_MAX_MS = 2200;
/** The fade out at the end, counted inside each plan's total. */
export const LEAVE_MS = 240;

/** What the launch plays at one effects level; the design's timeline, squeezed under the cap. */
export type LaunchPlan = {
  level: EffectsLevel;
  /** From the first frame until it has faded out. */
  ms: number;
  /** Cracks across the glass; 0 for none. */
  cracks: number;
  /** The glass shatters and flies at the viewer. */
  shards: boolean;
  shake: boolean;
  /** The stamp that slams on after the break, if any. */
  stamp?: string;
  /** Red edges and a red flash. */
  fury: boolean;
};

const PLANS: Record<EffectsLevel, Omit<LaunchPlan, "level">> = {
  off: { ms: 800, cracks: 0, shards: false, shake: false, fury: false },
  low: { ms: 1200, cracks: 0, shards: false, shake: false, fury: false },
  medium: { ms: 1500, cracks: 7, shards: false, shake: false, fury: false },
  high: { ms: 1900, cracks: 10, shards: true, shake: true, stamp: "ON THE CLOCK", fury: false },
  extreme: { ms: 2000, cracks: 15, shards: true, shake: true, stamp: "ON THE CLOCK!!", fury: true },
};

/** Reduced motion plays as Off: the logo fades in, nothing flashes or moves. */
export function launchPlan(effects: EffectsLevel, reducedMotion: boolean): LaunchPlan {
  const level = reducedMotion ? "off" : (effects in PLANS ? effects : "high");
  return { level, ...PLANS[level] };
}

/** How much longer to hold before fading out: the plan's own length, unless it was skipped. Never waits on the app. */
export function holdMs(plan: LaunchPlan, elapsed: number, skipped: boolean): number {
  return skipped ? 0 : Math.max(0, plan.ms - LEAVE_MS - elapsed);
}

/** The status line under the bar, by how far the load has got. */
export const STAGES = {
  saves: "Reading your saves…",
  app: "Waking the foreman…",
  ready: "Clocking in…",
} as const;
