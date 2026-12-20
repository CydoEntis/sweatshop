import type { EffectsLevel } from "../../shared/types";

/** What one effects level shows. Rage itself (heat, crew size, points) is the same at every level. */
export type EffectsProfile = {
  /** The highest step of the heat colours the window may reach, 0 to 4. */
  glow: number;
  /** Flame height, 0 for none. */
  flames: number;
  /** How many embers, 0 for none. */
  embers: number;
  pops: boolean;
  stamps: boolean;
  shake: boolean;
  /** How much longer shakes last. */
  shakeScale: number;
  /** A burning edge on the window while the heat is high. */
  edge: boolean;
};

export const EFFECT_LEVELS: { id: EffectsLevel; name: string; desc: string }[] = [
  { id: "off", name: "Off", desc: "Base colours only: no fire, shaking, stamps or pop-ups. The score still counts." },
  { id: "low", name: "Low", desc: "A first tint of heat colour. Nothing moves." },
  { id: "medium", name: "Medium", desc: "Colour up to orange, gentle flames along the message box, points popping up." },
  { id: "high", name: "High", desc: "Everything: fire, embers, stamps and shakes." },
  { id: "extreme", name: "Extreme", desc: "Taller flames, more embers, longer shakes and a burning window edge." },
];

const PROFILES: Record<EffectsLevel, EffectsProfile> = {
  off: { glow: 0, flames: 0, embers: 0, pops: false, stamps: false, shake: false, shakeScale: 1, edge: false },
  low: { glow: 1, flames: 0, embers: 0, pops: false, stamps: false, shake: false, shakeScale: 1, edge: false },
  medium: { glow: 2, flames: 0.5, embers: 0, pops: true, stamps: false, shake: false, shakeScale: 1, edge: false },
  high: { glow: 4, flames: 1, embers: 1, pops: true, stamps: true, shake: true, shakeScale: 1, edge: false },
  extreme: { glow: 4, flames: 1.6, embers: 2.4, pops: true, stamps: true, shake: true, shakeScale: 1.5, edge: true },
};

/** The level's profile; reduced motion keeps its colours and stops everything that moves. */
export function effectsOf(level: EffectsLevel, reducedMotion: boolean): EffectsProfile {
  const p = PROFILES[level] ?? PROFILES.high;
  return reducedMotion ? { ...p, flames: 0, embers: 0, pops: false, stamps: false, shake: false, edge: false } : p;
}

/** Saved levels from before there were five: full was today's High. */
export function effectsLevel(saved: unknown): EffectsLevel {
  if (saved === "full") return "high";
  return EFFECT_LEVELS.some((l) => l.id === saved) ? (saved as EffectsLevel) : "high";
}
