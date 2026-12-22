import { describe, expect, it } from "vitest";
import { NO_MODS } from "../../shared/types";
import { MAX_SWARM } from "./rage";
import { pointsOf, scoreOrder } from "./orderScore";

const calm = { heat: 0, streak: 0, lastReplyAt: 0 };

describe("scoreOrder", () => {
  it("scores a polite order at Calm with no streak", () => {
    const s = scoreOrder({ words: "please fix the tests", keys: [], mods: NO_MODS }, calm, 1_000);
    expect(s.level).toBe(0);
    expect(s.streak).toBe(0);
    expect(s.mult).toBe(1);
    expect(s.total).toBe(pointsOf(s.bonuses));
    expect(s.heat).toBeGreaterThan(0);
  });

  it("reads a shouted order as angry and starts a streak", () => {
    const s = scoreOrder({ words: "FIX IT NOW!!!", keys: [], mods: NO_MODS }, calm, 1_000);
    expect(s.level).toBeGreaterThanOrEqual(2);
    expect(s.streak).toBe(1);
  });

  it("multiplies the bonuses by the streak", () => {
    const s = scoreOrder({ words: "FIX IT NOW!!!", keys: [], mods: NO_MODS }, { heat: 0, streak: 2, lastReplyAt: 900 }, 1_000);
    expect(s.mult).toBe(3);
    expect(s.total).toBe(pointsOf(s.bonuses) * 3);
  });

  it("sends Max swarm out asking for every employee", () => {
    const s = scoreOrder({ words: "go", keys: [], mods: { ...NO_MODS, max: true } }, calm, 1_000);
    expect(s.mods.swarm).toBe(MAX_SWARM);
  });
});

describe("pointsOf", () => {
  it("adds up the bonuses", () => {
    expect(pointsOf([{ label: "a", points: 2 }, { label: "b", points: 3 }])).toBe(5);
    expect(pointsOf([])).toBe(0);
  });
});
