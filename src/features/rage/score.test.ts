import { describe, expect, it } from "vitest";
import { readMessage } from "./heat";
import { multiplier, nextStreak, orderBonuses, rankFor, STREAK_WINDOW_MS } from "./score";
import { NO_MODS } from "../../shared/types";

describe("score", () => {
  it("itemises an order's bonuses", () => {
    const bonuses = orderBonuses(3, readMessage("SHIP IT NOW!!!", []), { ...NO_MODS, swarm: 4, mega: true });
    expect(bonuses).toEqual([
      { label: "Unhinged", points: 800 },
      { label: "Caps lock", points: 300 },
      { label: "!!!", points: 150 },
      { label: "No essays", points: 150 },
      { label: "Swarm ×4", points: 240 },
      { label: "Mega cook", points: 300 },
    ]);
  });

  it("counts max swarm as 16", () => {
    const bonuses = orderBonuses(0, readMessage("please", []), { ...NO_MODS, max: true, swarm: 16 });
    expect(bonuses).toContainEqual({ label: "Max swarm ×16", points: 960 });
  });

  it("builds a streak only from angry orders in the window", () => {
    expect(nextStreak(0, 2, 0, 1000)).toBe(1);
    expect(nextStreak(1, 3, 1000, 1000 + STREAK_WINDOW_MS - 1)).toBe(2);
    expect(nextStreak(3, 3, 1000, 1000 + STREAK_WINDOW_MS + 1)).toBe(1);
    expect(nextStreak(5, 1, 1000, 1001)).toBe(0);
    expect(multiplier(0)).toBe(1);
    expect(multiplier(12)).toBe(8);
  });

  it("ranks the boss", () => {
    expect(rankFor(0)).toMatchObject({ level: 1, name: "Mildly peeved", next: 2000, progress: 0 });
    expect(rankFor(4000)).toMatchObject({ level: 2, progress: 0.5 });
    expect(rankFor(1_000_000)).toMatchObject({ level: 7, name: "Final boss", next: undefined, progress: 1 });
  });
});
