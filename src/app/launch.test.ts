import { describe, expect, it } from "vitest";
import { holdMs, LAUNCH_MAX_MS, LEAVE_MS, launchPlan } from "./launch";

const LEVELS = ["off", "low", "medium", "high", "extreme"] as const;

describe("the launch plan", () => {
  it("follows the effects level, longer and louder as it goes up", () => {
    const plans = LEVELS.map((l) => launchPlan(l, false));
    expect(plans.map((p) => p.level)).toEqual([...LEVELS]);
    expect(plans.map((p) => p.ms)).toEqual([...plans.map((p) => p.ms)].sort((a, b) => a - b));
    expect(plans.map((p) => p.cracks)).toEqual([...plans.map((p) => p.cracks)].sort((a, b) => a - b));
  });

  it("is over inside the cap at every level", () => {
    for (const l of LEVELS) expect(launchPlan(l, false).ms).toBeLessThanOrEqual(LAUNCH_MAX_MS);
  });

  it("only breaks the glass, shakes and stamps from High up", () => {
    expect(launchPlan("medium", false)).toMatchObject({ shards: false, shake: false });
    expect(launchPlan("medium", false).stamp).toBeUndefined();
    expect(launchPlan("high", false)).toMatchObject({ shards: true, shake: true, stamp: "ON THE CLOCK" });
    expect(launchPlan("extreme", false)).toMatchObject({ fury: true, stamp: "ON THE CLOCK!!" });
    expect(launchPlan("high", false).fury).toBe(false);
  });

  it("plays as Off when the system asks for reduced motion, whatever the level", () => {
    for (const l of LEVELS) expect(launchPlan(l, true)).toEqual(launchPlan("off", false));
  });

  it("falls back to High for a level it doesn't know", () => {
    expect(launchPlan("loud" as never, false).level).toBe("high");
  });
});

describe("how long it holds", () => {
  const plan = launchPlan("high", false);

  it("holds until the fade out is due", () => {
    expect(holdMs(plan, 500, false)).toBe(plan.ms - LEAVE_MS - 500);
  });

  it("doesn't wait when it has already played through", () => {
    expect(holdMs(plan, plan.ms, false)).toBe(0);
  });

  it("leaves at once when skipped", () => {
    expect(holdMs(plan, 100, true)).toBe(0);
  });
});
