import { describe, expect, it } from "vitest";
import { loudness, rms, SHOUT_RMS, shoutPoints, spoken } from "./shout";

describe("shout", () => {
  it("measures a slice's level", () => {
    expect(rms(new Float32Array([0.5, -0.5, 0.5, -0.5]))).toBeCloseTo(0.5);
    expect(rms(new Float32Array())).toBe(0);
  });

  it("calls an order shouted when enough of the speech was loud, ignoring silence", () => {
    const silence = Array<number>(50).fill(0.001);
    expect(loudness([...silence, 0.05, 0.06, 0.07, 0.3]).shouted).toBe(false);
    expect(loudness([...silence, 0.05, 0.3, 0.35, 0.4]).shouted).toBe(true);
    expect(loudness(silence).shouted).toBe(false);
  });

  it("gives heat only for yelling, more the louder", () => {
    expect(shoutPoints(SHOUT_RMS - 0.01)).toBe(0);
    expect(shoutPoints(SHOUT_RMS)).toBe(1);
    expect(shoutPoints(0.9)).toBe(4);
  });

  it("drops Whisper's filler captions and capitalises a yell", () => {
    expect(spoken(" [BLANK_AUDIO] fix the build (music) now ", false)).toBe("fix the build now");
    expect(spoken("fix the build now", true)).toBe("FIX THE BUILD NOW");
  });
});
