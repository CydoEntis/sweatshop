import { describe, expect, it } from "vitest";
import { CLAUDE_MODELS } from "../models/models";
import { botModelName, fitEffort } from "./botModel";

describe("a bot's model", () => {
  it("move a level the model doesn't take to the nearest it does", () => {
    expect(fitEffort("high", undefined)).toBe("high");
    expect(fitEffort("high", ["low", "medium"])).toBe("medium");
    expect(fitEffort("medium", ["low", "high"])).toBe("low");
    expect(fitEffort(undefined, ["low"])).toBeUndefined();
  });

  it("name the model the way the list does", () => {
    expect(botModelName({ provider: "claude", model: "opus" })).toBe("Opus");
    expect(botModelName({ provider: "claude", model: "" })).toBe("Default");
    expect(botModelName({ provider: "claude", model: "claude-opus-4-8" }, CLAUDE_MODELS)).toBe("Opus 4.8");
  });
});
