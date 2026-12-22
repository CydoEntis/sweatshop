import { describe, expect, it } from "vitest";
import { SHADES, THEMES, accentOf, onAccent, themeShades, twinOf } from "./theme";

const lightCss = import.meta.glob("./light.css", { query: "?raw", import: "default", eager: true });
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const SURFACES = ["0a0908", "110f0d", "1c1814", "332c25"];
const lightness = (hex: string) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return (Math.max(...v) + Math.min(...v)) / 2;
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
    expect(light.length).toBeGreaterThan(0);
    for (const { id } of light) {
      const shades = themeShades(id);
      const red = (hex: string) => parseInt((shades[hex] ?? "").slice(1, 3), 16);
      expect(red("0a0908")).toBeGreaterThan(0xe0);
      expect(red("f5efe6")).toBeLessThan(0x30);
    }
  });

  it("make Graphite grey, and Pitch black a charcoal rather than pure black", () => {
    expect(themeShades("graphite")["1c1814"]).toBe("#181818");
    const page = lightness(themeShades("pitch")["0a0908"]!);
    expect(page).toBeGreaterThan(0.04);
    expect(page).toBeLessThan(0.07);
  });

  it("pair each twin back with its twin", () => {
    for (const { id, twin } of THEMES) {
      if (twin) expect(twinOf(twin), id).toBe(id);
    }
  });

  it("keep light pages soft and dark pages from crushing", () => {
    for (const { id, light } of THEMES) {
      const page = lightness(themeShades(id)["0a0908"]!);
      if (light) expect(page, `${id} page`).toBeLessThanOrEqual(0.96);
      else expect(page, `${id} page`).toBeGreaterThanOrEqual(0.034);
    }
  });

  it("step the surfaces apart: page, panel, raised card and border", () => {
    for (const { id } of THEMES) {
      const shades = themeShades(id);
      const steps = SURFACES.map((hex) => lightness(shades[hex]!));
      for (let i = 1; i < steps.length; i++) expect(Math.abs(steps[i]! - steps[i - 1]!), `${id}: surface ${i}`).toBeGreaterThanOrEqual(0.02);
      expect(Math.abs(steps[2]! - steps[0]!), `${id}: page to raised`).toBeGreaterThanOrEqual(0.05);
    }
  });

  it("set the sidebar apart from the page by at least four points of lightness, with no border", () => {
    for (const { id } of THEMES) {
      const shades = themeShades(id);
      const gap = Math.abs(lightness(shades["1a1612"]!) - lightness(shades["0a0908"]!));
      expect(gap, `${id}: sidebar against page`).toBeGreaterThanOrEqual(0.04);
    }
  });

  it("read the text on every accent fill at AA", () => {
    for (const theme of THEMES.filter((t) => t.accent)) {
      const fill = accentOf(theme)!.fill;
      expect(contrast(onAccent(fill), fill), `${theme.id}: text on accent`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keep body text at AA and muted text readable in every theme", () => {
    const floors = { f5efe6: 7, d3c9bc: 4.5, b3a899: 4.5, "857b6f": 3 };
    for (const { id } of THEMES) {
      const shades = themeShades(id);
      for (const [text, floor] of Object.entries(floors)) {
        for (const ground of SURFACES.slice(0, 3)) expect(contrast(shades[text]!, shades[ground]!), `${id}: ${text} on ${ground}`).toBeGreaterThanOrEqual(floor);
      }
    }
  });

  it("give each accent enough contrast: on the page for dark themes, under white text for light ones", () => {
    for (const theme of THEMES.filter((t) => t.accent)) {
      const shades = themeShades(theme.id);
      const accent = accentOf(theme)!;
      for (const ground of SURFACES.slice(0, 3)) {
        if (theme.light) expect(contrast(accent.text, shades[ground]!), `${theme.id}: text on ${ground}`).toBeGreaterThanOrEqual(4.5);
        else expect(contrast(accent.fill, shades[ground]!), `${theme.id}: accent on ${ground}`).toBeGreaterThanOrEqual(4);
      }
      if (theme.light) expect(contrast("#ffffff", accent.fill), `${theme.id}: white on accent`).toBeGreaterThanOrEqual(4.5);
    }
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
