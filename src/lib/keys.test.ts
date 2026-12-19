import { describe, expect, it } from "vitest";
import { comboOf, usable } from "./keys";

const press = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe("shortcuts", () => {
  it("names a press the way settings store it", () => {
    expect(comboOf(press("n", { ctrlKey: true, metaKey: true }))).toMatch(/^Mod\+N$/);
    expect(comboOf(press("Escape"))).toBe("Escape");
    expect(comboOf(press("F", { altKey: true, shiftKey: true }))).toBe("Alt+Shift+F");
    expect(comboOf(press("Shift", { shiftKey: true }))).toBeUndefined();
  });

  it("won't bind keys that type or that the box needs", () => {
    expect(usable("A")).toBe(false);
    expect(usable("Enter")).toBe(false);
    expect(usable("Mod+J")).toBe(true);
    expect(usable("Escape")).toBe(true);
  });
});
