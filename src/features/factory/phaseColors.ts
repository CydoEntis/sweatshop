import type { CSSProperties } from "react";
import { LANES, type LaneId } from "./line";

/** What the boss picked, by phase; a phase left out follows the theme. */
export type PhaseColors = Partial<Record<LaneId, string>>;

/**
 * Each phase's own colour out of the theme's tokens, so it follows the theme. Steel, rust and
 * olive are mixed with the page's text so they stay readable from Soot to Paper.
 */
export const DEFAULT_PHASE_COLORS: Record<LaneId, string> = {
  intake: "color-mix(in srgb, #7f9aab 70%, var(--dim))",
  spec: "color-mix(in srgb, #b8603c 80%, var(--dim))",
  build: "var(--orange)",
  review: "color-mix(in srgb, #8f9a4e 80%, var(--dim))",
  approve: "var(--yellow)",
  "needs-human": "var(--red)",
  done: "var(--good)",
};

/** The picker's palette: soot, rust, copper, ember and steel. */
export const PHASE_SWATCHES = ["#ff7a2f", "#d9803a", "#b8603c", "#a8323e", "#b89a45", "#8f9a4e", "#5f8f62", "#7f9aab", "#6b7a8a", "#9a948a"] as const;

const HEX = /^#[0-9a-f]{6}$/i;

/** Only known phases with a plain #rrggbb colour survive; anything else is a saved value gone bad. */
export function cleanPhaseColors(saved: unknown): PhaseColors {
  if (!saved || typeof saved !== "object") return {};
  const out: PhaseColors = {};
  for (const { id } of LANES) {
    const v = (saved as Record<string, unknown>)[id];
    if (typeof v === "string" && HEX.test(v)) out[id] = v.toLowerCase();
  }
  return out;
}

export function resolvePhaseColors(overrides: PhaseColors | undefined): Record<LaneId, string> {
  return { ...DEFAULT_PHASE_COLORS, ...cleanPhaseColors(overrides) };
}

/** The CSS variables the lanes read their tint from. */
export function phaseVars(overrides: PhaseColors | undefined): CSSProperties {
  const colors = resolvePhaseColors(overrides);
  return Object.fromEntries(LANES.map(({ id }) => [`--ph-${id}`, colors[id]])) as CSSProperties;
}

/** One phase set to a swatch, or back to its default with `null`. */
export function withPhaseColor(overrides: PhaseColors | undefined, id: LaneId, color: string | null): PhaseColors {
  const { [id]: _dropped, ...rest } = cleanPhaseColors(overrides);
  return color ? { ...rest, [id]: color } : rest;
}
