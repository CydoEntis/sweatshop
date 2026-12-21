import { describe, expect, it } from "vitest";
import { pushBurn } from "./useClock";

describe("pushBurn", () => {
  it("adds the newest sample and keeps the last forty", () => {
    let h: number[] = [];
    for (let i = 1; i <= 45; i++) h = pushBurn(h, i);
    expect(h).toHaveLength(40);
    expect(h[0]).toBe(6);
    expect(h.at(-1)).toBe(45);
  });

  it("leaves a flat line as the same array, so nothing redraws", () => {
    let h: number[] = [];
    for (let i = 0; i < 40; i++) h = pushBurn(h, 0);
    expect(pushBurn(h, 0)).toBe(h);
    expect(pushBurn(h, 3)).not.toBe(h);
  });
});
