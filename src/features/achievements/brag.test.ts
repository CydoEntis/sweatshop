import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS, NO_PROGRESS, type Progress } from "./achievements";
import { addFriend, bragOf, decodeBrag, encodeBrag, ranked, removeFriend, type Brag } from "./brag";

const stats = { score: 12_000, streak: 0, bestStreak: 9, boils: 4, lastReplyAt: 0, helpersHired: 3, slips: 0, foremenFired: 2 };
const [first, second] = ACHIEVEMENTS;
const progress: Progress = { ...NO_PROGRESS, unlocked: { [first?.id ?? ""]: 1, [second?.id ?? ""]: 2 }, counts: { ...NO_PROGRESS.counts, yells: 7 } };

const brag = (name: string, score: number, at = 1): Brag => ({ ...bragOf(name, NO_PROGRESS, { ...stats, score }, at) });

describe("brag codes", () => {
  it("round-trip a boss's standing", () => {
    const b = bragOf("  Cydo  ", progress, stats, 1000);
    expect(b.name).toBe("Cydo");
    expect(b.got).toBe(2);
    expect(b.yells).toBe(7);
    const code = encodeBrag(b);
    expect(code.startsWith("SWEAT-")).toBe(true);
    expect(decodeBrag(code)).toEqual(b);
  });

  it("refuse codes that aren't, and drop what a code shouldn't hold", () => {
    expect(decodeBrag("hello")).toMatch(/isn't a Sweatshop code/);
    expect(decodeBrag("SWEAT-!!!")).toMatch(/broken/);
    const odd = encodeBrag({ ...bragOf("x", NO_PROGRESS, stats), score: -5 });
    expect(decodeBrag(odd)).toMatch(/changed/);
    const tricky = decodeBrag(encodeBrag({ ...bragOf("x\u0007y", NO_PROGRESS, stats), best: ["nope", first?.id ?? ""], rank: "God" }));
    expect(typeof tricky === "object" && tricky.best).toEqual([first?.id]);
    expect(typeof tricky === "object" && tricky.rank).not.toBe("God");
    expect(typeof tricky === "object" && tricky.name).toBe("xy");
  });

  it("keep one entry per friend, newest code winning, and rank you among them", () => {
    let board = addFriend({ me: "Cydo", friends: [] }, brag("Sam", 500, 5));
    board = addFriend(board, brag("sam", 900, 4));
    expect(board.friends[0]?.score).toBe(500);
    board = addFriend(board, brag("Sam", 50_000, 6));
    board = addFriend(board, brag("Ana", 100, 6));
    expect(ranked(brag("Cydo", 12_000), board.friends).map((r) => [r.b.name, r.you])).toEqual([
      ["Sam", false],
      ["Cydo", true],
      ["Ana", false],
    ]);
    expect(removeFriend(board, "Ana").friends.map((f) => f.name)).toEqual(["Sam"]);
  });
});
