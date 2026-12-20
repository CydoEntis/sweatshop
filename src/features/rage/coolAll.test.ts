import { describe, expect, it } from "vitest";
import { COOL_AFTER_MS } from "./heat";
import { coolAll } from "./coolAll";

describe("coolAll", () => {
  it("cools every gauge once the boss stops typing", () => {
    const cooled = coolAll({ a: 50, b: 20 }, "a", 0, COOL_AFTER_MS + 1);
    expect(cooled?.a).toBeLessThan(50);
    expect(cooled?.b).toBeLessThan(20);
  });

  it("keeps the open project hot while the boss types in it, and cools the rest", () => {
    const now = 10_000;
    const cooled = coolAll({ a: 50, b: 20 }, "a", now - 10, now);
    expect(cooled?.a).toBe(50);
    expect(cooled?.b).toBeLessThan(20);
  });

  it("says nothing changed when every gauge is cold", () => {
    expect(coolAll({ a: 0 }, undefined, 0, COOL_AFTER_MS + 1)).toBeUndefined();
    expect(coolAll({}, undefined, 0, 1)).toBeUndefined();
  });
});
