import { describe, expect, it } from "vitest";
import { NO_MODS } from "../../shared/types";
import { DEFAULT_SWARM, modOff, modTokens, toggleMod, withModOn } from "./mods";

describe("mods", () => {
  it("turns a swarm on at the default size, and off again", () => {
    const on = toggleMod(NO_MODS, "swarm");
    expect(on).toEqual({ mods: { ...NO_MODS, swarm: DEFAULT_SWARM }, on: true });
    expect(toggleMod(on!.mods, "swarm")).toEqual({ mods: NO_MODS, on: false });
  });

  it("keeps a swarm's size inside the limits", () => {
    expect(toggleMod(NO_MODS, "swarm", 99)?.mods.swarm).toBe(16);
    expect(toggleMod(NO_MODS, "swarm", 1)?.mods.swarm).toBe(2);
  });

  it("flips max swarm and the plain mods", () => {
    expect(toggleMod(NO_MODS, "maxswarm")).toEqual({ mods: { ...NO_MODS, max: true, swarm: 16 }, on: true });
    expect(toggleMod(NO_MODS, "megacook")).toEqual({ mods: { ...NO_MODS, mega: true }, on: true });
    expect(toggleMod({ ...NO_MODS, cook: true }, "cook")).toEqual({ mods: NO_MODS, on: false });
    expect(toggleMod(NO_MODS, "review")).toBeUndefined();
  });

  it("sends an order typed after a mod with that mod on", () => {
    expect(withModOn(NO_MODS, "swarm", 6)).toEqual({ ...NO_MODS, swarm: 6 });
    expect(withModOn({ ...NO_MODS, max: true, swarm: 16 }, "swarm")).toEqual({ ...NO_MODS, swarm: DEFAULT_SWARM });
    expect(withModOn({ ...NO_MODS, swarm: 4 }, "overtime")).toEqual({ ...NO_MODS, swarm: 4, overtime: true });
  });

  it("shows a chip per mod and takes each one off", () => {
    const mods = { ...NO_MODS, swarm: 6, mega: true, overtime: true };
    expect(modTokens(mods).map((t) => t.text)).toEqual(["/swarm ×6", "/megacook", "/overtime"]);
    expect(modTokens({ ...mods, max: true })[0]?.text).toBe("/maxswarm ×16");
    expect(modOff("maxswarm")).toEqual({ swarm: 0, max: false });
    expect(modOff("megacook")).toEqual({ mega: false });
    expect(modOff("cook")).toEqual({ cook: false });
  });
});
