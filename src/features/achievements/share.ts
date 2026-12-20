import type { Achievement, Tier } from "./achievements";

/** The share card's size: what X, Bluesky and Reddit show in full under a post. */
export const CARD_W = 1200;
export const CARD_H = 630;

const TAGS = "#Sweatshop #RagePrompting";

/** A short post about an achievement, ready to paste anywhere. */
export function shareText(a: Achievement, tierName: string): string {
  const brag = a.tier === "mythic" ? " Almost nobody gets this one." : a.tier === "legendary" ? " Legendary." : "";
  return `🏆 Unlocked "${a.name}" (${tierName}) in Sweatshop: ${a.desc}${brag} ${TAGS}`;
}

/**
 * Escapes text for a link's query. encodeURIComponent leaves ! ' ( ) * ~ alone, and the app
 * only opens links made of escaped text, so those are escaped too.
 */
const enc = (text: string) => encodeURIComponent(text).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export type ShareSite = { id: "x" | "bsky" | "reddit"; name: string; url: (text: string, title: string) => string };

/** Each site's own "write a post" page, with the words filled in. */
export const SHARE_SITES: ShareSite[] = [
  { id: "x", name: "X", url: (text) => `https://x.com/intent/post?text=${enc(text)}` },
  { id: "bsky", name: "Bluesky", url: (text) => `https://bsky.app/intent/compose?text=${enc(text)}` },
  { id: "reddit", name: "Reddit", url: (text, title) => `https://www.reddit.com/submit?type=TEXT&title=${enc(title)}&text=${enc(text)}` },
];

/** Words broken into lines that fit a width, at most `max` lines; the last is cut with an ellipsis. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  let last = kept[max - 1] ?? "";
  while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
  kept[max - 1] = `${last.trimEnd()}…`;
  return kept;
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("couldn't draw a picture on the card"));
    img.src = src;
  });

export type CardInfo = { a: Achievement; tier: Tier; tierName: string; color: string; points: number; at: number; medalSvg: string; logo: string };

const DISPLAY = '"Inter Variable", Inter, system-ui, sans-serif';

/** Draws the achievement's card, the size social sites show in full, as a PNG. */
export async function drawCard(info: CardInfo): Promise<Blob> {
  // A font the page hasn't used yet isn't loaded; the card would fall back to another.
  await Promise.all([`italic 900 68px ${DISPLAY}`, `italic 800 28px ${DISPLAY}`, `500 32px ${DISPLAY}`].map((f) => document.fonts.load(f)));
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("this window can't draw pictures");
  const { a, color } = info;

  ctx.fillStyle = "#0a0908";
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const glow = ctx.createRadialGradient(240, 300, 20, 240, 300, 520);
  glow.addColorStop(0, `${color}55`);
  glow.addColorStop(1, "#0a090800");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, CARD_W, 10);

  const medal = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(info.medalSvg)}`);
  ctx.drawImage(medal, 80, 150, 300, 300);

  const x = 440;
  const width = CARD_W - x - 70;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.font = `italic 800 28px ${DISPLAY}`;
  ctx.fillText("ACHIEVEMENT UNLOCKED", x, 150);

  ctx.fillStyle = "#f5efe6";
  ctx.font = `italic 900 68px ${DISPLAY}`;
  const name = wrap(ctx, a.name, width, 2);
  name.forEach((line, i) => ctx.fillText(line, x, 232 + i * 76));
  let y = 232 + name.length * 76;

  ctx.fillStyle = "#b8ad9f";
  ctx.font = `500 32px ${DISPLAY}`;
  const desc = wrap(ctx, a.desc, width, 3);
  desc.forEach((line, i) => ctx.fillText(line, x, y + 6 + i * 42));
  y += 6 + desc.length * 42 + 30;

  ctx.fillStyle = color;
  ctx.font = `italic 900 30px ${DISPLAY}`;
  ctx.fillText(`${info.tierName.toUpperCase()} · +${info.points.toLocaleString("en-US")}`, x, y);

  const logo = await loadImage(info.logo);
  ctx.drawImage(logo, 80, CARD_H - 92, 44, 44);
  ctx.fillStyle = "#f5efe6";
  ctx.font = `italic 900 30px ${DISPLAY}`;
  ctx.fillText("SWEATSHOP", 138, CARD_H - 58);
  ctx.fillStyle = "#7d7266";
  ctx.font = `500 22px ${DISPLAY}`;
  const when = new Date(info.at).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" });
  const tail = `Unlocked ${when}`;
  ctx.fillText(tail, CARD_W - 70 - ctx.measureText(tail).width, CARD_H - 60);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("couldn't make the picture"))), "image/png"));
}
