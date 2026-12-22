import { getCurrentWebview } from "@tauri-apps/api/webview";
import { errorText } from "../../shared/api";
import { logLine } from "../../shared/problems";

export type ThemeId =
  | "soot" | "graphite" | "midnight" | "pitch" | "ironworks" | "rusty" | "dystopian"
  | "boiler" | "steelmill" | "hazard" | "nightshift" | "foundry" | "blueprint"
  | "concrete" | "dusk" | "smoke"
  | "daylight" | "paper" | "fog" | "frost" | "galvanized" | "terracotta" | "memo"
  | "fluorescent" | "clipboard" | "drafting";

type Hsl = { h: number; s: number; l: number };

/**
 * Turns a shade's lightness over for the light themes: dark pages go light, pale text near black.
 * The surfaces (page, panel, raised, borders) step down about 3% each, so they stay apart without borders.
 */
const lit = (l: number) => (l < 0.25 ? 0.95 - (l - 0.035) * 1.2 : l < 0.4 ? 0.727 - (l - 0.25) * 0.65 : Math.max(0.05, 0.57 - (l - 0.4) * 0.95));

/** Soot's shades a page, a raised card, a border, then the five text steps, dimmest to brightest. */
const ANCHORS = ["0a0908", "1c1814", "332c25", "5a4f43", "857b6f", "b3a899", "d3c9bc", "f5efe6"] as const;

/** The lightness each anchor takes: page, raised card, border, faint, dim2, dim, ink2, ink. */
type Levels = readonly [number, number, number, number, number, number, number, number];

/** Moves every shade along a line drawn through the anchors, so surfaces and text keep their steps. */
const curve = (h: number, s: number, levels: Levels) => {
  const xs = [0, ...ANCHORS.map((a) => toHsl(a).l), 1];
  const ys = [Math.max(0, levels[0] - 0.03), ...levels, Math.min(1, levels[7] + 0.04)];
  return (c: Hsl): Hsl => {
    const i = Math.max(1, xs.findIndex((x) => x >= c.l));
    const t = (c.l - xs[i - 1]!) / (xs[i]! - xs[i - 1]!);
    return { h, s: c.l < 0.4 ? s : s * 0.5, l: ys[i - 1]! + (ys[i]! - ys[i - 1]!) * t };
  };
};

type Theme = { id: ThemeId; name: string; desc: string; light?: boolean; mid?: boolean; twin?: ThemeId; accent?: string; shade: (c: Hsl) => Hsl };

/**
 * The themes repaint the shades: backgrounds, borders and text. Rage colours (orange, red, yellow)
 * stay, because they show how angry the floor is. A theme's own accent colours the buttons,
 * selections and the quiet glow.
 */
export const THEMES: Theme[] = [
  { id: "soot", name: "Soot", desc: "Warm browns, like a factory floor.", shade: (c) => c },
  { id: "graphite", name: "Graphite", desc: "Plain greys.", shade: (c) => ({ ...c, s: 0 }) },
  { id: "midnight", name: "Midnight", desc: "Cold blue-black.", shade: (c) => ({ h: 222, s: c.l < 0.6 ? 0.24 : 0.14, l: c.l }) },
  { id: "pitch", name: "Pitch black", desc: "Deep charcoal for dark rooms and OLED. Nearly nothing lit.", shade: curve(0, 0, [0.05, 0.15, 0.26, 0.38, 0.52, 0.66, 0.8, 0.94]) },
  { id: "ironworks", name: "Ironworks", desc: "Cold steel greys.", shade: (c) => ({ h: 208, s: c.l < 0.5 ? 0.1 : 0.05, l: c.l < 0.3 ? c.l * 1.12 : c.l }) },
  { id: "rusty", name: "Rusty", desc: "Warm rust browns.", shade: (c) => ({ h: 16, s: c.l < 0.5 ? 0.36 : 0.22, l: c.l < 0.3 ? c.l * 1.08 : c.l }) },
  { id: "dystopian", name: "Dystopian", desc: "Muted concrete greens.", shade: (c) => ({ h: 84, s: c.l < 0.6 ? 0.13 : 0.08, l: c.l }) },
  { id: "boiler", name: "Boiler Room", desc: "Scorched red-black. Everything runs hot.", accent: "#ff5a36", shade: curve(8, 0.34, [0.065, 0.155, 0.255, 0.4, 0.54, 0.68, 0.81, 0.94]) },
  { id: "steelmill", name: "Steel Mill", desc: "Cold steel with a molten glow.", accent: "#ff8a1f", shade: curve(208, 0.13, [0.085, 0.18, 0.28, 0.4, 0.54, 0.68, 0.81, 0.94]) },
  { id: "hazard", name: "Hazard", desc: "Charcoal and caution tape.", twin: "clipboard", accent: "#ffd000", shade: curve(42, 0.06, [0.07, 0.165, 0.27, 0.4, 0.54, 0.68, 0.81, 0.94]) },
  { id: "nightshift", name: "Night Shift", desc: "Dim safety-light green. Lights out, one lamp on.", twin: "fluorescent", accent: "#3fdc84", shade: curve(150, 0.2, [0.065, 0.155, 0.255, 0.4, 0.54, 0.68, 0.81, 0.94]) },
  { id: "foundry", name: "Foundry", desc: "Brown-black, copper on the pour.", accent: "#e0803f", shade: curve(26, 0.3, [0.065, 0.15, 0.25, 0.4, 0.54, 0.68, 0.81, 0.94]) },
  { id: "blueprint", name: "Blueprint", desc: "Deep blue with chalk-white lines.", twin: "drafting", accent: "#4fd3ff", shade: curve(216, 0.55, [0.14, 0.235, 0.33, 0.45, 0.58, 0.71, 0.84, 0.96]) },
  { id: "concrete", name: "Concrete", desc: "Flat warm grey, poured and left.", mid: true, accent: "#ffb54a", shade: curve(36, 0.05, [0.23, 0.31, 0.39, 0.55, 0.71, 0.83, 0.92, 0.98]) },
  { id: "dusk", name: "Dusk", desc: "Dim warm grey, low glare, long hours.", mid: true, accent: "#ff9d70", shade: curve(24, 0.1, [0.22, 0.3, 0.38, 0.52, 0.69, 0.8, 0.9, 0.97]) },
  { id: "smoke", name: "Smoke", desc: "Mid cool grey, like the air by the furnace.", mid: true, accent: "#4fcfc4", shade: curve(214, 0.07, [0.24, 0.32, 0.4, 0.54, 0.7, 0.82, 0.91, 0.98]) },
  // Each light theme is the twin of a dark one, listed in the same order.
  { id: "paper", name: "Paper", desc: "Warm off-white, soft on the eyes.", light: true, twin: "soot", shade: (c) => ({ h: 36, s: c.l < 0.2 ? 0.3 : 0.12, l: lit(c.l) }) },
  { id: "fog", name: "Fog", desc: "Plain light greys.", light: true, twin: "graphite", shade: (c) => ({ h: 0, s: 0, l: lit(c.l) }) },
  { id: "frost", name: "Frost", desc: "Cold blue-white.", light: true, twin: "midnight", shade: (c) => ({ h: 218, s: c.l < 0.4 ? 0.3 : 0.18, l: lit(c.l) }) },
  { id: "daylight", name: "Daylight", desc: "Soft off-white, bright but not glaring.", light: true, twin: "pitch", shade: (c) => ({ h: 220, s: 0.08, l: lit(c.l) + (c.l < 0.25 ? 0.005 : 0) }) },
  { id: "galvanized", name: "Galvanized", desc: "Bright zinc greys.", light: true, twin: "ironworks", shade: (c) => ({ h: 205, s: 0.1, l: lit(c.l) * (c.l < 0.25 ? 0.99 : 0.98) }) },
  { id: "terracotta", name: "Terracotta", desc: "Sun-baked clay.", light: true, twin: "rusty", shade: (c) => ({ h: 18, s: c.l < 0.4 ? 0.42 : 0.3, l: lit(c.l) }) },
  { id: "memo", name: "Memo", desc: "Soft green-tinted paper.", light: true, twin: "dystopian", shade: (c) => ({ h: 76, s: c.l < 0.4 ? 0.18 : 0.1, l: lit(c.l) }) },
  { id: "fluorescent", name: "Fluorescent Office", desc: "Pale green-grey, flickering overhead tubes.", light: true, twin: "nightshift", accent: "#17795a", shade: curve(150, 0.1, [0.93, 0.87, 0.76, 0.45, 0.34, 0.27, 0.18, 0.09]) },
  { id: "clipboard", name: "Clipboard", desc: "Cream form paper with a caution stripe.", light: true, twin: "hazard", accent: "#8f6500", shade: curve(46, 0.3, [0.93, 0.87, 0.76, 0.4, 0.34, 0.27, 0.18, 0.09]) },
  { id: "drafting", name: "Drafting Table", desc: "Pale blue-white, ruled in cold ink.", light: true, twin: "blueprint", accent: "#0b64a0", shade: curve(212, 0.28, [0.94, 0.88, 0.77, 0.46, 0.34, 0.27, 0.18, 0.09]) },
];

/** The same theme on the other side: a dark one's light twin, or the other way round. */
export function twinOf(id: ThemeId): ThemeId {
  return THEMES.find((t) => t.id === id)?.twin ?? THEMES.find((t) => t.twin === id)?.id ?? id;
}

/** The shades styles.css paints through a variable, each named after its colour in Soot. */
export const SHADES = [
  "0a0908", "0b0a09", "0c0a08", "0c0a09", "0d0b0a", "0e0c0a", "0e0c0b",
  "0f0c0a", "100d0b", "100e0c", "110e0b", "110f0d", "120f0d", "13100d", "14100c",
  "141110", "15110e", "15120f", "160f0b", "16120f", "161310", "17130f", "171411",
  "1a130d", "1a140e", "1a1612", "1a1613", "1c1511", "1c1813", "1c1814", "1e1a16", "1f1a15",
  "221c17", "221d18", "221e1a", "231d18", "241e18", "26201a", "26211c", "2a231d", "2a241e",
  "2a241f", "332c25", "3a322a", "463d33", "5a4e44", "5a4f43", "5e554b", "6f665b",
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
  "6f665b": 0.38,
  "7a7064": 0.37,
  "857b6f": 0.36,
  "8f8578": 0.36,
  "968c7f": 0.35,
  "5a4f43": 0.42,
  "5a4e44": 0.42,
  "5e554b": 0.41,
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

/** A theme's own accent: the fill for buttons and rings, and the shade used for text, deeper on a light page. */
export function accentOf(theme: Theme | undefined): { fill: string; text: string } | undefined {
  if (!theme?.accent) return undefined;
  if (!theme.light) return { fill: theme.accent, text: theme.accent };
  const c = toHsl(theme.accent.slice(1));
  return { fill: theme.accent, text: `#${toHex({ ...c, l: c.l * 0.85 })}` };
}

const rel = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

/** Text on an accent fill: near-black on a bright accent, white on a deep one, whichever reads better. */
export function onAccent(fill: string): string {
  const l = rel(fill);
  return 1.05 / (l + 0.05) > (l + 0.05) / 0.056 ? "#ffffff" : "#1a1208";
}

/** Paints the page in a theme. Soot is the stylesheet's own colours, so it sets nothing. */
export function applyTheme(id: ThemeId, root: HTMLElement = document.documentElement) {
  root.dataset.theme = id;
  const theme = THEMES.find((t) => t.id === id);
  root.dataset.mode = theme?.light ? "light" : "dark";
  const accent = accentOf(theme);
  for (const name of ["--accent", "--orange"]) {
    if (accent) root.style.setProperty(name, name === "--accent" ? accent.fill : accent.text);
    else root.style.removeProperty(name);
  }
  if (accent) root.style.setProperty("--on-accent", onAccent(accent.fill));
  else root.style.removeProperty("--on-accent");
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
