import { describe, expect, it } from "vitest";
import { SHADES, THEMES, themeShades, twinOf } from "./theme";

const lightCss = import.meta.glob("./light.css", { query: "?raw", import: "default", eager: true });
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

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

  it("turn the light themes over: a light page with dark text", () => {
    const light = THEMES.filter((t) => t.light);
    expect(light).toHaveLength(THEMES.length - light.length);
    for (const { id } of light) {
      expect(twinOf(twinOf(id))).toBe(id);
      const shades = themeShades(id);
      const red = (hex: string) => parseInt((shades[hex] ?? "").slice(1, 3), 16);
      expect(red("0a0908")).toBeGreaterThan(0xe0);
      expect(red("f5efe6")).toBeLessThan(0x30);
    }
  });

  it("make Graphite grey and Pitch black darker", () => {
    expect(themeShades("graphite")["1c1814"]).toBe("#181818");
    const pitch = themeShades("pitch")["1c1814"] ?? "";
    expect(parseInt(pitch.slice(1, 3), 16)).toBeLessThan(0x10);
  });

  it("keep text readable on the light pages", () => {
    // The soot shades a page, a panel and a raised card are painted with, and the text shades on them.
    const grounds = ["0a0908", "110f0d", "1c1814"];
    const floors = { f5efe6: 4.5, d3c9bc: 4.5, b3a899: 4.5, "857b6f": 4.5, "5a4f43": 3 };
    for (const { id } of THEMES.filter((t) => t.light)) {
      const shades = themeShades(id);
      for (const [text, floor] of Object.entries(floors)) {
        for (const ground of grounds) {
          const ratio = contrast(shades[text]!, shades[ground]!);
          expect(ratio, `${id}: ${text} on ${ground}`).toBeGreaterThanOrEqual(floor);
        }
      }
    }
  });

  it("draw the accent colours dark enough for light pages", () => {
    const sheet = String(Object.values(lightCss)[0]);
    const accents = [...sheet.matchAll(/--(?:yellow|orange|red|bad|good|gold|pg-amber|pg-copper|pg-green|pg-red|pg-purple|pg-blue|copper|fx-red|fx-amber|fx-green):\s*(#[0-9a-f]{6})/g)].map((m) => m[1]!);
    expect(accents.length).toBeGreaterThan(10);
    for (const { id } of THEMES.filter((t) => t.light)) {
      const shades = themeShades(id);
      for (const accent of accents) {
        for (const ground of ["0a0908", "110f0d", "1c1814"]) {
          expect(contrast(accent, shades[ground]!), `${id}: ${accent} on ${ground}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
