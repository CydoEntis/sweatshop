import { describe, expect, it } from "vitest";
import { compactNote, compactPrompt, contextHeat, contextPercent, meterFor, parseCompact, clearRefusal, CLEARED_NOTE, shouldRemind, windowFor } from "./context";

describe("context meter", () => {
  it("rounds the percent and caps it at 100", () => {
    expect(contextPercent(50_000, 200_000)).toBe(25);
    expect(contextPercent(250_000, 200_000)).toBe(100);
    expect(contextPercent(10, 0)).toBe(0);
  });
  it("is calm to 70, amber past it, red past 90", () => {
    expect(contextHeat(70)).toBe("calm");
    expect(contextHeat(71)).toBe("warm");
    expect(contextHeat(90)).toBe("warm");
    expect(contextHeat(91)).toBe("hot");
  });
  it("prefers the window the agent reported, then a table, then a safe default", () => {
    expect(windowFor("claude", "opus", 1_000_000)).toBe(1_000_000);
    expect(windowFor("claude", "opus[1m]")).toBe(1_000_000);
    expect(windowFor("claude", "")).toBe(200_000);
    expect(windowFor("codex", "gpt-5")).toBe(272_000);
  });
  it("has no meter before any context is known", () => {
    expect(meterFor({ provider: "claude", model: "", context: undefined })).toBeUndefined();
    expect(meterFor({ provider: "claude", model: "", context: { tokens: 150_000 } })).toMatchObject({ percent: 75, heat: "warm", window: 200_000 });
  });
  it("reminds at or past the setting, never when it is 0", () => {
    expect(shouldRemind(85, 85)).toBe(true);
    expect(shouldRemind(84, 85)).toBe(false);
    expect(shouldRemind(99, 0)).toBe(false);
  });
});

describe("compaction text", () => {
  it("says before and after, or what it can", () => {
    expect(compactNote(182_000, 21_000)).toBe("Compacted: 182k tokens → 21k tokens");
    expect(compactNote(182_000)).toBe("Compacted: 182k tokens, now a short summary.");
    expect(compactNote()).toBe("Compacted: the chat is shorter now.");
  });
});

describe("/compact", () => {
  it("takes optional focus words", () => {
    expect(parseCompact("/compact")).toEqual({ focus: "" });
    expect(parseCompact("/compact keep the API decisions")).toEqual({ focus: "keep the API decisions" });
    expect(parseCompact("/compactor")).toBeUndefined();
    expect(parseCompact("compact")).toBeUndefined();
  });
  it("builds the command Claude Code is sent", () => {
    expect(compactPrompt("")).toBe("/compact");
    expect(compactPrompt("api")).toBe("/compact api");
  });
});

describe("/clear", () => {
  it("is refused while the foreman is busy, with the words the boss reads", () => {
    expect(clearRefusal({ fresh: false, busy: true, hasSession: true })).toBe("Wait for this order to finish, or press Stop first");
  });
  it("has nothing to clear in a new chat or a session already started over", () => {
    expect(clearRefusal({ fresh: true, busy: false, hasSession: false })).toMatch(/Nothing to clear/);
    expect(clearRefusal({ fresh: false, busy: false, hasSession: false })).toMatch(/already starts a fresh session/);
  });
  it("goes ahead for an idle chat with a session, and leaves a divider that says so", () => {
    expect(clearRefusal({ fresh: false, busy: false, hasSession: true })).toBeUndefined();
    expect(CLEARED_NOTE).toBe("Context cleared · the next order starts a fresh session");
  });
});
