import { describe, expect, it } from "vitest";
import { afterReply, blankBot, BOT_NAMES, BOT_TEMPLATES, botPreamble, finishBot, fromTemplate, helloText, LOOK_PARTS, randomName, readRoster, shortName, stepPart, untouchedStarter, withPreamble, withTemplate } from "./bots";

describe("bots", () => {
  it("step a part round its options, both ways", () => {
    const wear = LOOK_PARTS.find((p) => p.key === "wear")!;
    const look = blankBot("b", () => 0).look;
    expect(look.wear).toBe("Worn");
    expect(stepPart(look, wear, -1).wear).toBe("Wrecked");
    expect(stepPart(stepPart(look, wear, 1), wear, 1).wear).toBe("Wrecked");
    expect(stepPart(look, wear, 1).head).toBe(look.head);
  });

  it("go by a short name, and a new random one each roll", () => {
    expect(shortName("The Intern")).toBe("Intern");
    expect(shortName("Burnt-out Senior")).toBe("Burnt-out");
    expect(randomName(BOT_NAMES[0], () => 0)).not.toBe(BOT_NAMES[0]);
  });

  it("start over from a template but keep their name and agent", () => {
    const mine = { ...blankBot("b"), name: "Sprocket", provider: "codex" as const };
    const intern = BOT_TEMPLATES[0]!;
    const got = withTemplate(mine, intern);
    expect([got.id, got.name, got.provider, got.personality, got.from]).toEqual(["b", "Sprocket", "codex", intern.personality, intern.id]);
    expect(withTemplate(blankBot("c"), intern).name).toBe("Intern");
  });

  it("offers eight templates, none hired, with ids safe for folder names", () => {
    expect(BOT_TEMPLATES).toHaveLength(8);
    expect(BOT_TEMPLATES.filter((b) => b.status !== "hire")).toEqual([]);
    expect(new Set(BOT_TEMPLATES.map((b) => b.id)).size).toBe(8);
    for (const b of BOT_TEMPLATES) expect(b.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  });

  it("tells a new session who it plays and where its notes are, without touching the order", () => {
    const bot = BOT_TEMPLATES[1];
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
    const first = BOT_TEMPLATES[0];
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

  it("builds from a template under a new id, keeping the template's skills in its hello", () => {
    const docs = BOT_TEMPLATES.find((b) => b.id === "docs")!;
    const mine = fromTemplate(docs, "bot-9");
    expect(mine).toMatchObject({ id: "bot-9", from: "docs", name: "Docs Guy", status: "hire" });
    expect(helloText(mine)).toMatch(/^Per the onboarding guide.*\n\nI'm \*\*Docs Guy\*\*\. Quotes the documentation.*\n\nBring me docs and READMEs, API research and migration guides\. Keep me away from getting to the point and tokens\.\n\nWhat do you need\?$/s);
  });

  it("treats a template left on the roster by an older build as untouched until it's used or renamed", () => {
    const docs = BOT_TEMPLATES.find((b) => b.id === "docs")!;
    expect(untouchedStarter(docs)).toBe(true);
    expect(untouchedStarter({ ...docs, name: "Doc" })).toBe(false);
    expect(untouchedStarter({ ...docs, record: { ...docs.record, orders: 1 } })).toBe(false);
    expect(untouchedStarter(fromTemplate(docs, "bot-2"))).toBe(false);
  });
});
