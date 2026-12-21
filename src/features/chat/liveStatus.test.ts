import { describe, expect, it } from "vitest";
import { clock, LIVE_WORDS, liveWord, WORD_MS } from "./liveStatus";

describe("the working words", () => {
  it("keeps one word for a few seconds, then moves to a different one", () => {
    expect(liveWord(5, 0)).toBe(liveWord(5, WORD_MS - 1));
    expect(liveWord(5, WORD_MS)).not.toBe(liveWord(5, 0));
  });

  it("visits every word before it repeats", () => {
    const seen = new Set(LIVE_WORDS.map((_, i) => liveWord(3, i * WORD_MS)));
    expect(seen.size).toBe(LIVE_WORDS.length);
  });

  it("starts a different job on a different word and survives odd seeds", () => {
    expect(liveWord(1, 0)).not.toBe(liveWord(2, 0));
    expect(LIVE_WORDS).toContain(liveWord(-17.9, -5));
  });
});

describe("the clock", () => {
  it("reads seconds, minutes and hours", () => {
    expect(clock(0)).toBe("0s");
    expect(clock(42_900)).toBe("42s");
    expect(clock(724_000)).toBe("12m 04s");
    expect(clock(48 * 60_000)).toBe("48m 00s");
    expect(clock(3_900_000)).toBe("1h 05m");
    expect(clock(-5)).toBe("0s");
  });
});
