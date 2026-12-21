import { describe, expect, it } from "vitest";
import { CLAUDE_MODELS } from "./models";
import { allChoices, choiceKey, folds, highlightKey, nextTab, stepEffort, tabChoices } from "./picker";

const codex = [
  { id: "gpt-5", name: "GPT-5", desc: "", isDefault: true, older: false, efforts: ["low", "high"] },
  { id: "gpt-5-mini", name: "GPT-5 mini", desc: "Small", isDefault: false, older: false, efforts: [] },
];

describe("model picker", () => {
  it("lists Claude's aliases until Claude Code answers, then Codex after its Default", () => {
    const all = allChoices(codex, undefined);
    expect(all.slice(0, CLAUDE_MODELS.length)).toEqual(CLAUDE_MODELS);
    const codexOnes = all.filter((m) => m.provider === "codex");
    expect(codexOnes.map((m) => m.id)).toEqual(["", "gpt-5", "gpt-5-mini"]);
    expect(codexOnes[0]?.efforts).toEqual(["low", "high"]);
  });

  it("puts Codex's older models last, tagged Older", () => {
    const old = { id: "gpt-4", name: "GPT-4", desc: "Legacy", isDefault: false, older: true, efforts: [] };
    const codexOnes = allChoices([old, ...codex], undefined).filter((m) => m.provider === "codex");
    expect(codexOnes.map((m) => [m.id, m.tag])).toEqual([
      ["", "Recommended"],
      ["gpt-5", undefined],
      ["gpt-5-mini", undefined],
      ["gpt-4", "Older"],
    ]);
    expect(codexOnes[3]?.desc).toBe("Legacy");
  });

  it("searches every agent, or shows the open tab or the favourites", () => {
    const all = allChoices(codex, undefined);
    expect(tabChoices(all, "mini", "claude", []).map((m) => m.id)).toEqual(["gpt-5-mini"]);
    expect(tabChoices(all, "codex", "claude", []).every((m) => m.provider === "codex")).toBe(true);
    expect(tabChoices(all, "", "codex", [])).toHaveLength(3);
    expect(tabChoices(all, "", "fav", ["claude:opus"]).map((m) => m.id)).toEqual(["opus"]);
  });

  it("folds long tabs but never a search", () => {
    const all = allChoices(codex, undefined);
    expect(folds(all, false, "")).toBe(true);
    expect(folds(all, true, "")).toBe(false);
    expect(folds(all, false, "o")).toBe(false);
  });

  it("highlights the model pointed at, else the one in use, else the first", () => {
    const shown = CLAUDE_MODELS;
    expect(highlightKey(shown, "claude:haiku", "claude:opus")).toBe("claude:haiku");
    expect(highlightKey(shown, "codex:gone", "claude:opus")).toBe("claude:opus");
    expect(highlightKey(shown, undefined, "codex:x")).toBe(choiceKey(shown[0]!));
  });

  it("steps reasoning within what the model takes, landing on medium first", () => {
    expect(stepEffort(undefined, undefined, 1)).toBe("medium");
    expect(stepEffort(undefined, undefined, -1)).toBe("medium");
    expect(stepEffort(undefined, "max", 1)).toBe("max");
    expect(stepEffort(["low", "high"], "low", 1)).toBe("high");
  });

  it("cycles the tabs both ways", () => {
    expect(nextTab("fav", false)).toBe("claude");
    expect(nextTab("codex", false)).toBe("fav");
    expect(nextTab("fav", true)).toBe("codex");
  });
});
