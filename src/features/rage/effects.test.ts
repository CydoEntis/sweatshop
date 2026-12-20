import { describe, expect, it } from "vitest";
import { effectsLevel, effectsOf } from "./effects";

describe("effects levels", () => {
  it("grow from nothing to everything", () => {
    expect(effectsOf("off", false)).toMatchObject({ glow: 0, flames: 0, pops: false, stamps: false, shake: false });
    expect(effectsOf("low", false)).toMatchObject({ glow: 1, flames: 0, pops: false });
    expect(effectsOf("medium", false)).toMatchObject({ glow: 2, embers: 0, pops: true, stamps: false, shake: false });
    expect(effectsOf("high", false)).toMatchObject({ glow: 4, flames: 1, stamps: true, shake: true });
    expect(effectsOf("extreme", false)).toMatchObject({ flames: 1.6, embers: 2.4, shakeScale: 1.5, edge: true });
  });

  it("stop moving under reduced motion but keep their colour", () => {
    expect(effectsOf("extreme", true)).toMatchObject({ glow: 4, flames: 0, embers: 0, shake: false, stamps: false, pops: false, edge: false });
  });

  it("read the old three levels", () => {
    expect(effectsLevel("full")).toBe("high");
    expect(effectsLevel("low")).toBe("low");
    expect(effectsLevel("loud")).toBe("high");
  });
});
