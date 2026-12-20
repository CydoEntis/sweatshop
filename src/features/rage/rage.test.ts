import { describe, expect, it } from "vitest";
import { addedLines, buildPrompt, withHandover } from "./rage";
import { NO_MODS } from "../../shared/types";

describe("rage", () => {
  it("adds nothing to a calm order", () => {
    expect(addedLines(0, NO_MODS)).toEqual([]);
    expect(buildPrompt("  fix it  ", [])).toBe("fix it");
  });

  it("adds more lines the angrier the order", () => {
    expect(addedLines(1, NO_MODS)).toHaveLength(1);
    expect(addedLines(3, NO_MODS).length).toBeGreaterThan(addedLines(2, NO_MODS).length);
  });

  it("asks for a swarm and keeps the boss's words untouched", () => {
    const lines = addedLines(0, { ...NO_MODS, swarm: 6, cook: true });
    expect(lines[0]).toMatch(/hire 6 helper agents/);
    expect(buildPrompt("fix src/App.tsx", lines).startsWith("fix src/App.tsx\n\n")).toBe(true);
  });

  it("puts the handover note ahead of the order", () => {
    expect(withHandover("- done: A", "do B")).toMatch(/^Handover note[\s\S]*- done: A[\s\S]*do B$/);
  });
});
