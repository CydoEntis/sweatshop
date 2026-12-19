import { describe, expect, it } from "vitest";
import { capsRatio, keysPerSecond, typingAnger } from "./anger";
import { addHeat, COLD, heatNow, isBoiling, levelForHeat, MAX_HEAT } from "./heat";
import { multiplierFor, nextCombo, rankFor, scorePrompt, COMBO_WINDOW_MS } from "./score";

describe("anger", () => {
  it("reads capitals only with enough letters", () => {
    expect(capsRatio("OK")).toBe(0);
    expect(capsRatio("FIX THE BUILD")).toBe(1);
    expect(capsRatio("Fix the build")).toBeCloseTo(1 / 11);
  });

  it("counts recent keys only", () => {
    expect(keysPerSecond([0, 3700, 4500, 5000], 5100)).toBeCloseTo(3 / 1.5);
  });

  it("rates calm typing calm and shouting angry", () => {
    expect(typingAnger({ text: "please fix the build", kps: 3, capsLock: false })).toBeLessThan(0.2);
    const furious = typingAnger({ text: "FIX IT NOWWWW!!!!", kps: 12, capsLock: true });
    expect(furious).toBeGreaterThan(0.9);
  });
});

describe("heat", () => {
  it("holds, then cools, never below zero", () => {
    const hot = addHeat(COLD, 50, 1000);
    expect(heatNow(hot, 2000)).toBe(50);
    expect(heatNow(hot, 1000 + 3000 + 10_000)).toBe(25);
    expect(heatNow(hot, 10_000_000)).toBe(0);
  });

  it("boils at the top and stops there", () => {
    const boiling = addHeat(addHeat(COLD, 80, 0), 80, 10);
    expect(boiling.value).toBe(MAX_HEAT);
    expect(isBoiling(boiling, 10)).toBe(true);
  });

  it("decides the rage level from the heat", () => {
    expect([0, 24, 25, 49, 50, 74, 75, 100].map(levelForHeat)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });
});

describe("score", () => {
  it("itemises an angry order", () => {
    const { bonuses, total } = scorePrompt({
      level: 3,
      text: "REDO THE ROADS!!!",
      capsLock: true,
      peakKps: 9,
      megaCook: false,
      combo: 1,
    });
    expect(bonuses.map((b) => b.label)).toEqual(["Unhinged", "Caps lock", "!!!", "Furious typing", "No essays"]);
    expect(total).toBe(500 + 250 + 120 + 150 + 100);
  });

  it("multiplies combos up to a cap", () => {
    expect(multiplierFor(1)).toBe(1);
    expect(multiplierFor(3)).toBe(2);
    expect(multiplierFor(50)).toBe(4);
  });

  it("keeps a combo only while replies are fresh", () => {
    expect(nextCombo(2, 1000, 1000 + COMBO_WINDOW_MS)).toBe(3);
    expect(nextCombo(2, 1000, 1001 + COMBO_WINDOW_MS)).toBe(1);
    expect(nextCombo(2, undefined, 0)).toBe(1);
  });

  it("ranks and shows progress to the next rank", () => {
    expect(rankFor(0)).toMatchObject({ name: "Mildly peeved", next: 1000, progress: 0 });
    expect(rankFor(2000)).toMatchObject({ name: "Visibly annoyed", next: 3000, progress: 0.5 });
    expect(rankFor(1e9)).toMatchObject({ name: "Final boss", next: undefined, progress: 1 });
  });
});
