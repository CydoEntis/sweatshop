/**
 * Stacks the designer's bot parts (src/assets/bot-parts) into one portrait, calm or raging. The
 * parts are the app's own files, bundled at build time; nothing from a bot's saved look reaches
 * the markup except through the fixed option names below.
 */

import manifest from "../../assets/bot-parts/manifest.json";
import type { BotLook } from "./bots";

const RAW = import.meta.glob("../../assets/bot-parts/**/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const file = (path: string) => RAW[`../../assets/bot-parts/${path}`] ?? "";

type Part = { option: string; file: string; label?: string; z?: string };
const LAYERS = manifest.layers as Record<string, Part[]>;
const STAGE: string = manifest.stage;

/** Every id the parts use goes in one shared <defs>, renamed so nothing else on the page collides. */
const PREFIX = "ssb-";

/** A part's drawing, without its <svg> and stage wrapper; clip paths move to the shared defs. */
function inner(path: string, clips: string[]): string {
  let s = file(path)
    .replace(/^<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/<defs>[\s\S]*?<\/defs>/, "")
    .trim()
    .replace(/^<g transform="[^"]*">/, "")
    .replace(/<\/g>$/, "");
  // Clip paths are per head shape (and the body), so each file's gets its own name, made from the file's.
  const key = path.replace(/\.svg$/, "").replace(/[^a-z0-9]+/gi, "-");
  const own = new Set<string>();
  s = s.replace(/<clipPath id="([^"]+)">([\s\S]*?)<\/clipPath>/g, (_m, id: string, body: string) => {
    own.add(id);
    clips.push(`<clipPath id="${PREFIX}${id}-${key}">${body}</clipPath>`);
    return "";
  });
  return s.replace(/url\(#([A-Za-z]+)\)/g, (_m, id: string) => `url(#${PREFIX}${id}${own.has(id) ? `-${key}` : ""})`);
}

const clips: string[] = [];
const PARTS = new Map<string, string>();
for (const layer of Object.values(LAYERS)) for (const p of layer) PARTS.set(p.file, inner(p.file, clips));

/** The shared gradients, the sticker outline and every clip path, for one hidden <svg> on the page. */
export const BOT_DEFS = (() => {
  const defs = /<defs>([\s\S]*?)<\/defs>/.exec(file("body/body.svg"))?.[1] ?? "";
  return defs.replace(/id="([^"]+)"/g, `id="${PREFIX}$1"`).replace(/url\(#([^)]+)\)/g, `url(#${PREFIX}$1)`) + clips.join("");
})();

const byLabel = (layer: string, label: string, raging: boolean): string | undefined => {
  const parts = LAYERS[layer] ?? [];
  const base = parts.find((p) => p.label === label && !p.option.endsWith("-rage"));
  if (!base) return undefined;
  const rage = raging ? parts.find((p) => p.option === `${base.option}-rage`) : undefined;
  return (rage ?? base).file;
};
const zOf = (layer: string, label: string) => (LAYERS[layer] ?? []).find((p) => p.label === label)?.z;

/** Parts that hang off the body rather than the head, so they don't slump with it. */
const ON_BODY = /^(body|holding\/(tie|lanyard|mug|clipboard|wrench|coin|book|bandana|stacks))/;
/** Calm bots slump; raging ones stand straight. */
const SLUMP = "rotate(-4 256 380)";

const cache = new Map<string, string>();

/** The portrait's inner markup, in stacking order. */
export function composeBot(look: BotLook, raging: boolean): string {
  const key = `${JSON.stringify(look)}|${raging}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const holding = byLabel("holding", look.holding, raging);
  const top = byLabel("uptop", look.top, raging);
  const hz = zOf("holding", look.holding) ?? "mid";
  const tz = zOf("uptop", look.top) ?? "front";
  const files = [
    hz === "back" ? holding : undefined,
    tz === "back" ? top : undefined,
    "body/body.svg",
    hz === "mid" ? holding : undefined,
    byLabel("head", look.head, raging) ?? "head/box.svg",
    byLabel("wear", look.wear, raging),
    byLabel("eyes", look.eyes, raging),
    byLabel("mouth", look.mouth, raging),
    tz === "front" ? top : undefined,
    hz === "top" ? holding : undefined,
    raging ? "mood/rage.svg" : "mood/calm.svg",
  ].filter((f): f is string => Boolean(f));
  const body = files.map((f) => (raging || ON_BODY.test(f) ? PARTS.get(f) : `<g transform="${SLUMP}">${PARTS.get(f)}</g>`)).join("");
  const out = `<g filter="url(#${PREFIX}cut)"><g transform="${STAGE}">${body}</g></g>`;
  cache.set(key, out);
  return out;
}

/** Paint is the only colour a look carries; anything but a hex colour falls back to steel. */
export const safePaint = (paint: string) => (/^#[0-9a-f]{6}$/i.test(paint) ? paint : "#6A615A");

/** The whole bot, and the head crop the small sizes use. */
export const FULL_VIEW = "0 0 512 512";
/** Square on the head itself (heads sit at about 122–377 across and 203–417 down), so the face is
 * in the middle; hats and antennas run off the top. */
export const HEAD_VIEW = "110 166 284 284";
