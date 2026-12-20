import { describe, expect, it } from "vitest";
import { SHADES, themeShades } from "./theme";

const css = Object.values(import.meta.glob("../../**/*.css", { query: "?raw", import: "default", eager: true }) as Record<string, string>).join("\n");

describe("themes", () => {
  it("know every shade the stylesheet paints through a variable", () => {
    const used = new Set([...css.matchAll(/var\(--c-([0-9a-f]{6})/g)].map((m) => m[1]));
    expect([...used].sort()).toEqual([...SHADES].sort());
  });

  it("leave Soot as the stylesheet has it", () => {
    const soot = themeShades("soot");
    for (const hex of SHADES) expect(soot[hex]).toBe(`#${hex}`);
  });

  it("make Graphite grey and Pitch black darker", () => {
    expect(themeShades("graphite")["1c1814"]).toBe("#181818");
    const pitch = themeShades("pitch")["1c1814"] ?? "";
    expect(parseInt(pitch.slice(1, 3), 16)).toBeLessThan(0x10);
  });
});
