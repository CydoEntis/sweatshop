import { describe, expect, it } from "vitest";
import { afterReply, blankBot, botPreamble, finishBot, readRoster, STARTER_BOTS, withPreamble } from "./bots";

describe("bots", () => {
  it("starts with eight bots, three on the bench, with ids safe for folder names", () => {
    expect(STARTER_BOTS).toHaveLength(8);
    expect(STARTER_BOTS.filter((b) => b.status === "bench").map((b) => b.id)).toEqual(["intern", "senior", "pincher"]);
    expect(new Set(STARTER_BOTS.map((b) => b.id)).size).toBe(8);
    for (const b of STARTER_BOTS) expect(b.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  });

  it("tells a new session who it plays and where its notes are, without touching the order", () => {
    const bot = STARTER_BOTS[1];
    if (!bot) throw new Error("no starter");
    const preamble = botPreamble(bot, "C:\\data\\bots\\senior\\NOTES.md");
    expect(preamble).toContain("you are Burnt-out Senior");
    expect(preamble).toContain("C:\\data\\bots\\senior\\NOTES.md");
    expect(preamble).toContain("never the quality, honesty or safety");
    expect(withPreamble(preamble, "fix the build")).toMatch(/---\n\nfix the build$/);
  });

  it("only saves a bot with a name, trimmed and capped", () => {
    const blank = blankBot("bot-1", () => 0);
    expect(finishBot(blank)).toBeUndefined();
    const done = finishBot({ ...blank, name: "  Gary  ", line: " hi ", personality: "x".repeat(2000) });
    expect(done?.name).toBe("Gary");
    expect(done?.line).toBe("hi");
    expect(done?.personality).toHaveLength(1500);
  });

  it("reads a saved roster, dropping anything that isn't a bot and filling missing records", () => {
    const first = STARTER_BOTS[0];
    if (!first) throw new Error("no starter");
    const { record: _dropped, ...noRecord } = first;
    const roster = readRoster([noRecord, { id: 3 }, null, "x"]);
    expect(roster).toHaveLength(1);
    expect(roster?.[0]?.record).toEqual({ orders: 0, tokens: 0, fired: 0 });
    expect(readRoster({})).toBeUndefined();
  });

  it("adds a finished reply to the record", () => {
    expect(afterReply({ orders: 2, tokens: 100, fired: 1 }, 50)).toEqual({ orders: 3, tokens: 150, fired: 1 });
    expect(afterReply({ orders: 0, tokens: 0, fired: 0 }, -5).tokens).toBe(0);
  });
});
