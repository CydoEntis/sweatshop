import { getCurrentWebview } from "@tauri-apps/api/webview";
import { errorText } from "../../shared/api";
import { logLine } from "../../shared/problems";

export type ThemeId = "soot" | "graphite" | "midnight" | "pitch" | "ironworks" | "rusty" | "dystopian" | "daylight" | "paper" | "fog" | "frost" | "galvanized" | "terracotta" | "memo";

type Hsl = { h: number; s: number; l: number };

/** Turns a shade's lightness over for the light themes: dark pages go light, pale text near black. */
const lit = (l: number) => (l < 0.4 ? 0.99 - l * 0.9 : Math.max(0.05, 0.57 - (l - 0.4) * 0.95));

/**
 * The themes repaint the shades: backgrounds, borders and text. Rage colours (orange, red, yellow)
 * stay, because they show how angry the floor is. The hard-work themes also lay a texture under
 * the sidebar, title bar and chat; styles.css draws it, by the page's data-theme.
 */
export const THEMES: { id: ThemeId; name: string; desc: string; light?: boolean; twin?: ThemeId; shade: (c: Hsl) => Hsl }[] = [
  { id: "soot", name: "Soot", desc: "Warm browns, like a factory floor.", shade: (c) => c },
  { id: "graphite", name: "Graphite", desc: "Plain greys.", shade: (c) => ({ ...c, s: 0 }) },
  { id: "midnight", name: "Midnight", desc: "Cold blue-black.", shade: (c) => ({ h: 222, s: c.l < 0.6 ? 0.24 : 0.14, l: c.l }) },
  { id: "pitch", name: "Pitch black", desc: "As dark as it gets, for OLED screens.", shade: (c) => ({ h: c.h, s: 0, l: c.l < 0.25 ? c.l * 0.45 : c.l }) },
  { id: "ironworks", name: "Ironworks", desc: "Cold steel and tread plate.", shade: (c) => ({ h: 208, s: c.l < 0.5 ? 0.1 : 0.05, l: c.l < 0.3 ? c.l * 1.12 : c.l }) },
  { id: "rusty", name: "Rusty", desc: "Corroded iron, left out in the rain.", shade: (c) => ({ h: 16, s: c.l < 0.5 ? 0.36 : 0.22, l: c.l < 0.3 ? c.l * 1.08 : c.l }) },
  { id: "dystopian", name: "Dystopian", desc: "Concrete, scanlines and hazard tape.", shade: (c) => ({ h: 84, s: c.l < 0.6 ? 0.13 : 0.08, l: c.l }) },
  // Each light theme is the twin of a dark one, listed in the same order.
  { id: "paper", name: "Paper", desc: "Warm off-white, soft on the eyes.", light: true, twin: "soot", shade: (c) => ({ h: 36, s: c.l < 0.2 ? 0.3 : 0.12, l: lit(c.l) }) },
  { id: "fog", name: "Fog", desc: "Plain light greys.", light: true, twin: "graphite", shade: (c) => ({ h: 0, s: 0, l: lit(c.l) }) },
  { id: "frost", name: "Frost", desc: "Cold blue-white.", light: true, twin: "midnight", shade: (c) => ({ h: 218, s: c.l < 0.4 ? 0.3 : 0.18, l: lit(c.l) }) },
  { id: "daylight", name: "Daylight", desc: "Pure white, for glare.", light: true, twin: "pitch", shade: (c) => ({ h: 220, s: 0.08, l: c.l < 0.05 ? 1 : lit(c.l) }) },
  { id: "galvanized", name: "Galvanized", desc: "Bright zinc and tread plate.", light: true, twin: "ironworks", shade: (c) => ({ h: 205, s: 0.1, l: lit(c.l) * 0.98 }) },
  { id: "terracotta", name: "Terracotta", desc: "Sun-baked clay.", light: true, twin: "rusty", shade: (c) => ({ h: 18, s: c.l < 0.4 ? 0.42 : 0.3, l: lit(c.l) }) },
  { id: "memo", name: "Memo", desc: "Old office paper and scanlines.", light: true, twin: "dystopian", shade: (c) => ({ h: 76, s: c.l < 0.4 ? 0.18 : 0.1, l: lit(c.l) }) },
];

/** The same theme on the other side: a dark one's light twin, or the other way round. */
export function twinOf(id: ThemeId): ThemeId {
  return THEMES.find((t) => t.id === id)?.twin ?? THEMES.find((t) => t.twin === id)?.id ?? id;
}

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

/** How wide the chat column may get; "full" uses the whole pane. */
export const CHAT_WIDTHS = [
  { value: "normal", name: "Normal", css: "760px" },
  { value: "wide", name: "Wide", css: "1100px" },
  { value: "full", name: "Full width", css: "100%" },
] as const;
export type ChatWidth = (typeof CHAT_WIDTHS)[number]["value"];

/** Sets the app's font, the chat's text size and how wide the chat is. */
export function applyType(font: FontId, chatSize: number, chatWidth: ChatWidth, root: HTMLElement = document.documentElement) {
  root.style.setProperty("--chat-width", CHAT_WIDTHS.find((w) => w.value === chatWidth)?.css ?? CHAT_WIDTHS[0].css);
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

/**
 * The shades text is drawn in, and the lightest each may be on a light page. Turning lightness over
 * leaves the mid greys at about 3:1 on white and the faintest at 1.5:1; these caps hold them to
 * 4.5:1 for the dim text the app is full of, and 3:1 for the faintest hints.
 */
const LIGHT_TEXT_MAX_L: Record<string, number> = {
  "6f665b": 0.4,
  "7a7064": 0.39,
  "857b6f": 0.38,
  "8f8578": 0.38,
  "968c7f": 0.37,
  "5a4f43": 0.46,
  "5a4e44": 0.46,
  "5e554b": 0.44,
};

/** The colour each shade takes in a theme. */
export function themeShades(id: ThemeId): Record<string, string> {
  const theme = THEMES.find((t) => t.id === id);
  const shade = theme?.shade ?? ((c: Hsl) => c);
  return Object.fromEntries(
    SHADES.map((hex) => {
      const c = shade(toHsl(hex));
      const cap = theme?.light ? LIGHT_TEXT_MAX_L[hex] : undefined;
      return [hex, `#${toHex(cap === undefined ? c : { ...c, l: Math.min(c.l, cap) })}`];
    }),
  );
}

/** Paints the page in a theme. Soot is the stylesheet's own colours, so it sets nothing. */
export function applyTheme(id: ThemeId, root: HTMLElement = document.documentElement) {
  root.dataset.theme = id;
  root.dataset.mode = THEMES.find((t) => t.id === id)?.light ? "light" : "dark";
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
