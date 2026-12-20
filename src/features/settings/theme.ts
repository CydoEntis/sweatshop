import { getCurrentWebview } from "@tauri-apps/api/webview";
import { errorText } from "../../shared/api";
import { logLine } from "../../shared/problems";

export type ThemeId = "soot" | "graphite" | "midnight" | "pitch" | "ironworks" | "rusty" | "dystopian";

type Hsl = { h: number; s: number; l: number };

/**
 * The themes repaint the shades: backgrounds, borders and text. Rage colours (orange, red, yellow)
 * stay, because they show how angry the floor is. The hard-work themes also lay a texture under
 * the sidebar, title bar and chat; styles.css draws it, by the page's data-theme.
 */
export const THEMES: { id: ThemeId; name: string; desc: string; shade: (c: Hsl) => Hsl }[] = [
  { id: "soot", name: "Soot", desc: "Warm browns, like a factory floor.", shade: (c) => c },
  { id: "graphite", name: "Graphite", desc: "Plain greys.", shade: (c) => ({ ...c, s: 0 }) },
  { id: "midnight", name: "Midnight", desc: "Cold blue-black.", shade: (c) => ({ h: 222, s: c.l < 0.6 ? 0.24 : 0.14, l: c.l }) },
  { id: "pitch", name: "Pitch black", desc: "As dark as it gets, for OLED screens.", shade: (c) => ({ h: c.h, s: 0, l: c.l < 0.25 ? c.l * 0.45 : c.l }) },
  { id: "ironworks", name: "Ironworks", desc: "Cold steel and tread plate.", shade: (c) => ({ h: 208, s: c.l < 0.5 ? 0.1 : 0.05, l: c.l < 0.3 ? c.l * 1.12 : c.l }) },
  { id: "rusty", name: "Rusty", desc: "Corroded iron, left out in the rain.", shade: (c) => ({ h: 16, s: c.l < 0.5 ? 0.36 : 0.22, l: c.l < 0.3 ? c.l * 1.08 : c.l }) },
  { id: "dystopian", name: "Dystopian", desc: "Concrete, scanlines and hazard tape.", shade: (c) => ({ h: 84, s: c.l < 0.6 ? 0.13 : 0.08, l: c.l }) },
];

/** The shades styles.css paints through a variable, each named after its colour in Soot. */
export const SHADES = [
  "050403", "0a0908", "0b0908", "0b0a09", "0c0a08", "0c0a09", "0d0b0a", "0e0c0a", "0e0c0b",
  "0f0c0a", "100d0b", "100e0c", "110e0b", "110f0d", "120f0c", "120f0d", "13100d", "14100c",
  "141110", "15110d", "15110e", "15120f", "160f0b", "16120f", "161310", "17130f", "171411",
  "1a130d", "1a140e", "1a1612", "1a1613", "1c1511", "1c1813", "1c1814", "1e1a16", "1f1a15",
  "221c17", "221d18", "221e1a", "231d18", "241e18", "26201a", "26211c", "2a231d", "2a241e",
  "2a241f", "2e2721", "332c25", "3a322a", "463d33", "5a4e44", "5a4f43", "5e554b", "6f665b",
  "7a7064", "857b6f", "8f8578", "968c7f", "b3a899", "d3c9bc", "ede4d8", "f5efe6", "fff8ee",
  "ffffff",
];

/** Fonts for the app's text. The logo, score and headings stay in Inter either way. */
export const FONTS = [
  { id: "inter", name: "Inter", stack: '"Inter Variable", Inter, system-ui, sans-serif' },
  { id: "system", name: "System", stack: 'system-ui, "Segoe UI", -apple-system, Roboto, Ubuntu, sans-serif' },
  { id: "mono", name: "Mono", stack: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace' },
  { id: "serif", name: "Serif", stack: 'Charter, "Iowan Old Style", Georgia, Cambria, "Times New Roman", serif' },
] as const;
export type FontId = (typeof FONTS)[number]["id"];

/** Sizes for chat text, in pixels. */
export const CHAT_SIZES = [
  { value: 13, name: "13" },
  { value: 14, name: "14" },
  { value: 15, name: "15" },
  { value: 16, name: "16" },
  { value: 18, name: "18" },
];

/** Sets the app's font and the chat's text size. */
export function applyType(font: FontId, chatSize: number, root: HTMLElement = document.documentElement) {
  root.style.setProperty("--font-ui", FONTS.find((f) => f.id === font)?.stack ?? FONTS[0].stack);
  root.style.setProperty("--chat-size", `${chatSize}px`);
}

/** UI sizes the boss can pick, as zoom factors. */
export const UI_SCALES = [
  { value: 0.85, name: "Small" },
  { value: 1, name: "Normal" },
  { value: 1.15, name: "Large" },
  { value: 1.3, name: "Huge" },
];

function toHsl(hex: string): Hsl {
  const part = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
  const [r, g, b] = [part(0), part(2), part(4)];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function toHex({ h, s, l }: Hsl): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [0, 8, 4].map((n) => Math.round(f(n) * 255).toString(16).padStart(2, "0")).join("");
}

/** The colour each shade takes in a theme. */
export function themeShades(id: ThemeId): Record<string, string> {
  const shade = THEMES.find((t) => t.id === id)?.shade ?? ((c: Hsl) => c);
  return Object.fromEntries(SHADES.map((hex) => [hex, `#${toHex(shade(toHsl(hex)))}`]));
}

/** Paints the page in a theme. Soot is the stylesheet's own colours, so it sets nothing. */
export function applyTheme(id: ThemeId, root: HTMLElement = document.documentElement) {
  root.dataset.theme = id;
  const shades = themeShades(id);
  for (const hex of SHADES) {
    if (id === "soot") root.style.removeProperty(`--c-${hex}`);
    else root.style.setProperty(`--c-${hex}`, shades[hex] ?? `#${hex}`);
  }
}

/** Zooms the whole window, the way the browser's own zoom does, so menus and drags still line up. */
export function applyScale(scale: number) {
  getCurrentWebview()
    .setZoom(scale)
    .catch((e: unknown) => logLine(`couldn't change the UI size: ${errorText(e)}`));
}
