import { describe, expect, it } from "vitest";
import { cool, COOL_AFTER_MS, heatAfterOrder, keyAnger, keyHeat, levelForHeat, messageLevel, messagePoints, readMessage, sendHeat } from "./heat";

describe("heat", () => {
  it("maps heat to the four levels", () => {
    expect([0, 24, 25, 49, 50, 74, 75, 100].map(levelForHeat)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it("holds while the boss is typing and cools after", () => {
    expect(cool(50, 1000, 0 + 1000 - COOL_AFTER_MS + 1)).toBe(50);
    expect(cool(50, 10_000, 0)).toBeCloseTo(49.6);
    expect(cool(0.1, 10_000, 0)).toBe(0);
  });

  it("scores single keys", () => {
    expect(keyAnger("a", "", 500)).toBe(0);
    expect(keyAnger("A", "", 500)).toBe(1);
    expect(keyAnger("!", "", 500)).toBe(2);
    expect(keyAnger("a", "", 30)).toBe(1);
    expect(keyAnger("o", "nooo", 500)).toBe(1);
    expect(keyHeat(5)).toBeCloseTo(1.6);
  });

  it("reads a whole message", () => {
    const keys = Array.from({ length: 10 }, (_, i) => i * 100);
    const r = readMessage("FIX IT NOWWWW!!!", keys);
    expect(r).toEqual({ capsy: true, bangs: 3, stretched: true, furious: true, words: 3 });
    expect(messagePoints(r)).toBe(6);
    expect(messageLevel(messagePoints(r))).toBe(3);
    expect(sendHeat(6)).toBe(18);
  });

  it("leaves the gauge inside the level an order was sent at", () => {
    expect(heatAfterOrder(0, 6, 3)).toBe(83);
    expect(levelForHeat(heatAfterOrder(0, 6, 3))).toBe(3);
    expect(heatAfterOrder(90, 6, 3)).toBe(100);
    expect(heatAfterOrder(10, 0, 0)).toBe(12);
  });

  it("doesn't call a short capital word shouting", () => {
    const r = readMessage("fix the API please", []);
    expect(r.capsy).toBe(false);
    expect(r.furious).toBe(false);
    expect(messagePoints(r)).toBe(0);
    expect(sendHeat(0)).toBe(2);
  });
});
