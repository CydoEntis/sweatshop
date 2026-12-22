import { describe, expect, it } from "vitest";
import { LANES } from "./line";
import { cleanPhaseColors, DEFAULT_PHASE_COLORS, PHASE_SWATCHES, phaseVars, resolvePhaseColors, withPhaseColor } from "./phaseColors";

describe("phase colours", () => {
  it("gives all seven phases a colour, none the same", () => {
    const colors = LANES.map((l) => DEFAULT_PHASE_COLORS[l.id]);
    expect(colors).toHaveLength(7);
    expect(new Set(colors).size).toBe(7);
  });

  it("offers swatches that are all different", () => {
    expect(new Set(PHASE_SWATCHES).size).toBe(PHASE_SWATCHES.length);
  });

  it("uses an override over the default and leaves the other phases alone", () => {
    const got = resolvePhaseColors({ done: "#112233" });
    expect(got.done).toBe("#112233");
    expect(got.approve).toBe(DEFAULT_PHASE_COLORS.approve);
  });

  it("drops unknown phases and bad colours when read back", () => {
    expect(cleanPhaseColors({ done: "#ABCDEF", build: "red", nope: "#000000", spec: 4 })).toEqual({ done: "#abcdef" });
    expect(cleanPhaseColors("x")).toEqual({});
  });

  it("sets and resets one phase, keeping a plain saveable object", () => {
    const set = withPhaseColor({ done: "#112233" }, "approve", "#445566");
    expect(JSON.parse(JSON.stringify(set))).toEqual({ done: "#112233", approve: "#445566" });
    expect(withPhaseColor(set, "done", null)).toEqual({ approve: "#445566" });
  });

  it("exposes one CSS variable per phase", () => {
    const vars = phaseVars({ build: "#010203" }) as Record<string, string>;
    expect(Object.keys(vars)).toHaveLength(7);
    expect(vars["--ph-build"]).toBe("#010203");
  });
});
