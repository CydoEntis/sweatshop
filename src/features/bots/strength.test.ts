import { describe, expect, it } from "vitest";
import { CLAUDE_MODELS, type ModelChoice } from "../models/models";
import { blankBot, botPreamble, BOT_TEMPLATES } from "./bots";
import { customised, fitEffort, rollPick, sessionPick, strengthLabel, strengthPick, withStrength } from "./strength";

/** What Claude Code lists: aliases for the current models, full ids for older ones. */
const CLAUDE: ModelChoice[] = [
  { provider: "claude", id: "", name: "Default", desc: "", tag: "Recommended" },
  { provider: "claude", id: "fable", name: "Fable 5.2", desc: "", efforts: ["low", "medium", "high", "xhigh", "max"] },
  { provider: "claude", id: "opus", name: "Opus 5.5", desc: "", efforts: ["low", "medium", "high", "xhigh", "max"] },
  { provider: "claude", id: "sonnet", name: "Sonnet 5.5", desc: "", efforts: ["low", "medium", "high"] },
  { provider: "claude", id: "haiku", name: "Haiku 5.5", desc: "" },
  { provider: "claude", id: "claude-opus-4-8", name: "Opus 4.8", desc: "", tag: "Older" },
];
const CODEX: ModelChoice[] = [
  { provider: "codex", id: "", name: "Default", desc: "", tag: "Recommended", efforts: ["low", "medium", "high", "xhigh"] },
  { provider: "codex", id: "gpt-6-codex", name: "GPT-6 Codex", desc: "", efforts: ["low", "medium", "high", "xhigh"] },
  { provider: "codex", id: "gpt-6-codex-mini", name: "GPT-6 Codex Mini", desc: "", efforts: ["medium", "high"] },
  { provider: "codex", id: "gpt-5-mini", name: "GPT-5 Mini", desc: "", tag: "Older", efforts: ["low"] },
];
const ALL = [...CLAUDE, ...CODEX];

describe("strengths", () => {
  it("set each strength's model and reasoning from Claude Code's list", () => {
    expect(strengthPick("Fast", "claude", ALL)).toEqual({ model: "sonnet", effort: "low" });
    expect(strengthPick("Careful", "claude", ALL)).toEqual({ model: "opus", effort: "high" });
    expect(strengthPick("Cheap", "claude", ALL)).toEqual({ model: "haiku", effort: "low" });
    expect(strengthPick("Chaotic", "claude", ALL)).toBeUndefined();
    // Before Claude Code answers, its aliases give the same picks.
    expect(strengthPick("Careful", "claude", CLAUDE_MODELS)).toEqual({ model: "opus", effort: "high" });
  });

  it("use Codex's default, or its smallest current model for Cheap at the lowest level it takes", () => {
    expect(strengthPick("Fast", "codex", ALL)).toEqual({ model: "", effort: "low" });
    expect(strengthPick("Careful", "codex", ALL)).toEqual({ model: "", effort: "high" });
    expect(strengthPick("Cheap", "codex", ALL)).toEqual({ model: "gpt-6-codex-mini", effort: "medium" });
    // Until Codex lists its models there's only its default.
    expect(strengthPick("Cheap", "codex", CLAUDE_MODELS)).toEqual({ model: "", effort: "low" });
  });

  it("fall back to the default model when a family isn't listed", () => {
    const noHaiku = CLAUDE.filter((m) => m.id !== "haiku");
    expect(strengthPick("Cheap", "claude", noHaiku)).toEqual({ model: "", effort: "low" });
  });

  it("find a family among full model ids too", () => {
    const full: ModelChoice[] = [{ provider: "claude", id: "claude-sonnet-5-5", name: "Sonnet 5.5", desc: "" }];
    expect(strengthPick("Fast", "claude", full)?.model).toBe("claude-sonnet-5-5");
  });

  it("move a level the model doesn't take to the nearest it does", () => {
    expect(fitEffort("high", undefined)).toBe("high");
    expect(fitEffort("high", ["low", "medium"])).toBe("medium");
    expect(fitEffort("medium", ["low", "high"])).toBe("low");
    expect(fitEffort("low", ["low"])).toBe("low");
  });

  it("say what they set", () => {
    expect(strengthLabel("Cheap", "claude", ALL)).toBe("Haiku 5.5 · low reasoning");
    expect(strengthLabel("Careful", "codex", ALL)).toBe("Default · high reasoning");
    expect(strengthLabel("Chaotic", "codex", ALL)).toBe("Random model · random reasoning");
  });

  it("set the model when picked, and show when the boss has changed it since", () => {
    const fast = withStrength(blankBot("b"), "Fast", ALL);
    expect([fast.tag, fast.model, fast.effort, fast.random]).toEqual(["Fast", "sonnet", "low", undefined]);
    expect(customised(fast, ALL)).toBe(false);
    expect(customised({ ...fast, effort: "max" }, ALL)).toBe(true);
    const chaos = withStrength(fast, "Chaotic", ALL);
    expect([chaos.model, chaos.effort, chaos.random]).toEqual(["", undefined, true]);
    expect(customised(chaos, ALL)).toBe(false);
    expect(customised({ ...chaos, random: undefined, model: "opus" }, ALL)).toBe(true);
    expect(customised(withStrength(chaos, "Careful", ALL), ALL)).toBe(false);
  });

  it("start a new bot as Careful on Claude Code's strongest everyday model", () => {
    const bot = blankBot("b");
    expect([bot.tag, bot.model, bot.effort]).toEqual(["Careful", "opus", "high"]);
  });

  it("leave a bot saved before strengths did anything as it was, shown as customised", () => {
    const old = { ...BOT_TEMPLATES.find((b) => b.id === "cowboy")!, id: "mine" };
    expect([old.tag, old.model, old.random]).toEqual(["Chaotic", "", undefined]);
    expect(customised(old, ALL)).toBe(true);
    expect(sessionPick(old, ALL)).toEqual({ model: "", effort: undefined });
  });

  it("roll a current, named model and a level it takes for a Chaotic bot's new session", () => {
    const chaos = withStrength(blankBot("b"), "Chaotic", ALL);
    for (const r of [0, 0.3, 0.6, 0.99]) {
      const pick = sessionPick(chaos, ALL, () => r);
      const model = CLAUDE.find((m) => m.id === pick.model);
      expect(model?.id).toBeTruthy();
      expect(model?.tag).not.toBe("Older");
      if (model?.efforts) expect(model.efforts).toContain(pick.effort);
    }
    expect(sessionPick(chaos, ALL, () => 0)).toEqual({ model: "fable", effort: "low" });
    expect(rollPick("codex", CLAUDE_MODELS, () => 0.99)).toEqual({ model: "", effort: "max" });
  });

  it("tell the agent how to work, beside the line that the work stays honest and safe", () => {
    const careful = botPreamble(blankBot("b"));
    expect(careful).toContain("run the relevant tests and checks before you say it's done");
    expect(careful).toContain("never the quality, honesty or safety of your work");
    expect(botPreamble({ ...blankBot("b"), tag: "Cheap" })).toContain("keep replies and diffs short");
    expect(botPreamble({ ...blankBot("b"), tag: "Fast" })).toContain("say what you skipped");
    expect(botPreamble({ ...blankBot("b"), tag: "Chaotic" })).toContain("Never gamble");
    expect(botPreamble({ ...blankBot("b"), tag: "Sleepy" as never })).not.toContain("undefined");
  });
});
