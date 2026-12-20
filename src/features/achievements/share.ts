import { achievement, ACHIEVEMENTS, type Achievement, type Tier } from "./achievements";
import type { Brag } from "./brag";

/** The share card's size: what X, Bluesky and Reddit show in full under a post. */
const CARD_W = 1200;
const CARD_H = 630;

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

const TEXT_X = 440;
const TEXT_RIGHT = 70;

/** Draws the achievement's card, the size social sites show in full, as a PNG. */
export async function drawCard(info: CardInfo): Promise<Blob> {
  const { canvas, ctx } = await canvasOf();

  paintBackground(ctx, info.color);
  const medal = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(info.medalSvg)}`);
  ctx.drawImage(medal, 80, 150, 300, 300);
  paintWords(ctx, info);
  paintFooter(ctx, await loadImage(info.logo), `Unlocked ${dateOf(info.at)}`);
  return png(canvas);
}

const png = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("couldn't make the picture"))), "image/png"));
const dateOf = (at: number) => new Date(at).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" });
const num = (n: number) => n.toLocaleString("en-US");

async function canvasOf(): Promise<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> {
  // A font the page hasn't used yet isn't loaded; the card would fall back to another.
  await Promise.all([`italic 900 68px ${DISPLAY}`, `italic 800 28px ${DISPLAY}`, `500 32px ${DISPLAY}`].map((f) => document.fonts.load(f)));
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("this window can't draw pictures");
  return { canvas, ctx };
}

/** A short post about a boss's standing, with their code for friends to add. */
export function bragText(b: Brag, code: string): string {
  return `${b.rank} in Sweatshop: ${num(b.score)} points, ${b.got} of ${ACHIEVEMENTS.length} achievements, best streak ${b.bestStreak}. Beat me: ${code} ${TAGS}`;
}

/** The boss's report card: rank, score, rage stats and the hardest achievements earned. */
export async function drawBragCard(b: Brag, logo: string, colors: Record<Tier, string>): Promise<Blob> {
  const { canvas, ctx } = await canvasOf();
  const copper = "#ff9f1c";
  paintBackground(ctx, copper);
  const x = 80;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = copper;
  ctx.font = `italic 800 28px ${DISPLAY}`;
  ctx.fillText("BOSS REPORT CARD", x, 110);
  ctx.fillStyle = "#f5efe6";
  ctx.font = `italic 900 68px ${DISPLAY}`;
  ctx.fillText(wrap(ctx, b.name, CARD_W - 2 * x, 1)[0] ?? "", x, 190);
  ctx.fillStyle = "#b8ad9f";
  ctx.font = `500 32px ${DISPLAY}`;
  ctx.fillText(`${b.rank} · level ${b.level}`, x, 240);
  ctx.fillStyle = copper;
  ctx.font = `italic 900 68px ${DISPLAY}`;
  ctx.fillText(`${num(b.score)} pts`, x, 330);
  ctx.fillStyle = "#b8ad9f";
  ctx.font = `500 28px ${DISPLAY}`;
  ctx.fillText(`${b.got} of ${ACHIEVEMENTS.length} achievements · best streak ${b.bestStreak} · ${num(b.yells)} yells · ${num(b.fired)} fired`, x, 385);
  b.best.forEach((id, i) => {
    const a = achievement(id);
    if (!a) return;
    ctx.fillStyle = colors[a.tier];
    ctx.font = `italic 800 30px ${DISPLAY}`;
    ctx.fillText(wrap(ctx, a.name, CARD_W - 2 * x, 1)[0] ?? "", x, 445 + i * 40);
  });
  paintFooter(ctx, await loadImage(logo), dateOf(b.at));
  return png(canvas);
}

function paintBackground(ctx: CanvasRenderingContext2D, color: string) {
  ctx.fillStyle = "#0a0908";
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const glow = ctx.createRadialGradient(240, 300, 20, 240, 300, 520);
  glow.addColorStop(0, `${color}55`);
  glow.addColorStop(1, "#0a090800");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, CARD_W, 10);
}

/** Lines of text from `y` down, `step` apart; returns how many it drew. */
function lines(ctx: CanvasRenderingContext2D, text: string, max: number, y: number, step: number): number {
  const kept = wrap(ctx, text, CARD_W - TEXT_X - TEXT_RIGHT, max);
  kept.forEach((line, i) => ctx.fillText(line, TEXT_X, y + i * step));
  return kept.length;
}

function paintWords(ctx: CanvasRenderingContext2D, info: CardInfo) {
  const { a, color } = info;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.font = `italic 800 28px ${DISPLAY}`;
  ctx.fillText("ACHIEVEMENT UNLOCKED", TEXT_X, 150);

  ctx.fillStyle = "#f5efe6";
  ctx.font = `italic 900 68px ${DISPLAY}`;
  let y = 232 + lines(ctx, a.name, 2, 232, 76) * 76;

  ctx.fillStyle = "#b8ad9f";
  ctx.font = `500 32px ${DISPLAY}`;
  y += 6 + lines(ctx, a.desc, 3, y + 6, 42) * 42 + 30;

  ctx.fillStyle = color;
  ctx.font = `italic 900 30px ${DISPLAY}`;
  ctx.fillText(`${info.tierName.toUpperCase()} · +${info.points.toLocaleString("en-US")}`, TEXT_X, y);
}

function paintFooter(ctx: CanvasRenderingContext2D, logo: HTMLImageElement, tail: string) {
  ctx.drawImage(logo, 80, CARD_H - 92, 44, 44);
  ctx.fillStyle = "#f5efe6";
  ctx.font = `italic 900 30px ${DISPLAY}`;
  ctx.fillText("SWEATSHOP", 138, CARD_H - 58);
  ctx.fillStyle = "#7d7266";
  ctx.font = `500 22px ${DISPLAY}`;
  ctx.fillText(tail, CARD_W - TEXT_RIGHT - ctx.measureText(tail).width, CARD_H - 60);
}
