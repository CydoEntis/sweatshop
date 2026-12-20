import { describe, expect, it } from "vitest";
import { ASK_RULES } from "../features/chat/ask";
import { composePrompt, handsOver } from "./order";

const told = { badge: "4120", shouts: 0, asks: true };

describe("composePrompt", () => {
  it("sends the order as it is to a session that knows the rules", () => {
    expect(composePrompt({ sent: "fix it", foreman: told, preambles: [], provider: "claude" })).toBe("fix it");
  });

  it("teaches a new session how to ask, once", () => {
    const prompt = composePrompt({ sent: "fix it", foreman: { ...told, asks: false }, preambles: [], provider: "claude" });
    expect(prompt.startsWith(ASK_RULES)).toBe(true);
    expect(prompt.endsWith("fix it")).toBe(true);
  });

  it("puts the handover note ahead of the order while it's waiting", () => {
    const foreman = { ...told, handover: "the note", handoverPending: true };
    expect(handsOver(foreman)).toBe(true);
    const prompt = composePrompt({ sent: "fix it", foreman, preambles: [], provider: "claude" });
    expect(prompt).toContain("the note");
    expect(prompt).toContain("fix it");
  });

  it("puts preambles outside, the last one outermost", () => {
    const prompt = composePrompt({ sent: "fix it", foreman: told, preambles: ["inner", "outer"], provider: "claude" });
    expect(prompt.indexOf("outer")).toBeLessThan(prompt.indexOf("inner"));
  });

  it("leads with a Claude Code skill's name, and leaves a Codex prompt alone", () => {
    expect(composePrompt({ sent: "the args", foreman: told, preambles: [], skill: "review", provider: "claude" })).toBe("/review\n\nthe args");
    expect(composePrompt({ sent: "", foreman: told, preambles: [], skill: "review", provider: "claude" })).toBe("/review");
    expect(composePrompt({ sent: "the args", foreman: told, preambles: [], skill: "review", provider: "codex" })).toBe("the args");
  });
});
