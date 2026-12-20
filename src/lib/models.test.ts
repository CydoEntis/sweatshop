import { describe, expect, it } from "vitest";
import { agentEfforts, claudeChoices, prettyModel } from "./models";

describe("agentEfforts", () => {
  it("keeps the levels Sweatshop offers, in its order", () => {
    expect(agentEfforts(["max", "low", "xhigh", "medium", "high"])).toEqual(["low", "medium", "high", "xhigh", "max"]);
    expect(agentEfforts(["minimal"])).toBeUndefined();
  });
});

describe("claudeChoices", () => {
  it("puts Default first and tags older models", () => {
    const list = claudeChoices([
      { id: "fable", name: "Fable 5.2", desc: "Toughest", older: false, efforts: ["low", "max"] },
      { id: "claude-opus-4-8", name: "Opus 4.8", desc: "", older: true, efforts: [] },
    ]);
    expect(list.map((m) => [m.id, m.tag])).toEqual([["", "Recommended"], ["fable", undefined], ["claude-opus-4-8", "Older"]]);
    expect(list[1]?.efforts).toEqual(["low", "max"]);
    expect(list[2]?.efforts).toBeUndefined();
  });
});

describe("prettyModel", () => {
  it("reads full model ids", () => {
    expect(prettyModel("claude-opus-4-8")).toBe("Opus 4.8");
    expect(prettyModel("claude-haiku-4-5-20251001")).toBe("Haiku 4.5");
    expect(prettyModel("fable")).toBe("Fable");
  });
});
