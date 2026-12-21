/**
 * The floor's fire, drawn on one canvas over the whole window: a glow and flames off the top of
 * the message box that build while the boss keeps rage typing, embers once it really burns,
 * sparks from angry keys, steam at the boiling point, and points flying into the score.
 */

type Kind = "ember" | "spark" | "steam";
type Particle = { kind: Kind; x: number; y: number; vx: number; vy: number; life: number; decay: number; r: number };
type Flyer = { text: string; color: string; x0: number; y0: number; x1: number; y1: number; t: number; frames: number; done: () => void };

export type Rect = { x: number; y: number; w: number; h: number };

export type FxSource = {
  /** 0 to 100. */
  heat: () => number;
  /** The message box, in canvas coordinates, or null when there isn't one. */
  box: () => Rect | null;
  /** 0 to 1: how long the boss has kept rage typing (see `rushNow`). */
  typing: () => number;
  /** The effects level's flame height: 0 for none, 1 for the full fire, more for taller. */
  flames: () => number;
  /** The effects level's embers: 0 for none, 1 for the usual, more for more. */
  embers: () => number;
};
/** Each angry key adds this much rush per anger point (plus one), so the fire needs a run of keys. */
export const RUSH_PER_KEY = 0.025;
/** Rush holds for a moment after the last key, then drains by half every RUSH_HALF_LIFE_MS. */
const RUSH_HOLD_MS = 500;
const RUSH_HALF_LIFE_MS = 1100;

export function rushNow(t: { at: number; rush: number }, now: number): number {
  const idle = now - t.at - RUSH_HOLD_MS;
  return idle <= 0 ? t.rush : t.rush * 0.5 ** (idle / RUSH_HALF_LIFE_MS);
}

/** Where along the rush each part of the fire starts. */
const GLOW_FROM = 0.08;
const FLAMES_FROM = 0.3;
const EMBERS_FROM_RUSH = 0.6;
/** With more embers than usual they start earlier in the rush too. */
const EMBERS_FROM_RUSH_MORE = 0.4;
/** UNHINGED heat leaves a low simmer even between bursts of typing. */
const SIMMER_HEAT = 75;
const SIMMER = 0.2;
const SPRITE_SIZE = 64;
/** The flame curtain: tongues this far apart, at most this tall, tapering over this much at each end. */
const TONGUE_GAP = 30;
const MAX_FLAME_HEIGHT = 96;
const EDGE_TAPER = 70;
/** Each layer of the curtain: how tall against the outer one, and its colours from base to tip. */
const FLAME_LAYERS = [
  { scale: 1, phase: 0, base: "255,70,25", tip: "200,20,30", alpha: 0.85 },
  { scale: 0.68, phase: 1.7, base: "255,150,40", tip: "255,80,20", alpha: 0.9 },
  { scale: 0.38, phase: 3.1, base: "255,244,200", tip: "255,190,70", alpha: 0.95 },
] as const;

/** Keeps the effect cheap on slower web views (Linux's especially). */
const MAX_PARTICLES = 700;

const FLY_FRAMES = 46;
const STEAM_PUFFS = 70;

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const particle = (kind: Kind, x: number, y: number, vx: number, vy: number, decay: number, r: number): Particle => ({ kind, x, y, vx, vy, life: 1, decay, r });

export class Fx {
  private particles: Particle[] = [];
  private flyers: Flyer[] = [];
  /** The canvas is already blank, so an idle frame has nothing to do. */
  private cleared = false;
  private raf = 0;
  private burn = 0;
  private ctx: CanvasRenderingContext2D | null = null;
  /** Soft round glows, drawn once, so each flame is a cheap image instead of a gradient. */
  private sprites: Record<"hot" | "warm" | "spark", HTMLCanvasElement>;

  constructor(
    private canvas: HTMLCanvasElement,
    private source: FxSource,
  ) {
    this.ctx = canvas.getContext("2d");
    this.sprites = { hot: sprite("255,214,120"), warm: sprite("255,120,40"), spark: sprite("255,236,170") };
  }

  start() {
    if (this.raf) return;
    const step = () => {
      this.raf = requestAnimationFrame(step);
      if (!document.hidden) this.draw();
    };
    this.raf = requestAnimationFrame(step);
  }

  /** Stops drawing and lands anything still flying, so no points are lost. */
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    const flying = this.flyers;
    this.flyers = [];
    this.particles = [];
    flying.forEach((f) => f.done());
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  get running() {
    return this.raf !== 0;
  }

  private add(p: Particle) {
    if (this.particles.length < MAX_PARTICLES) this.particles.push(p);
  }

  sparks(x: number, y: number, strength: number) {
    // Sparks fly only where embers do: Medium's gentle fire has neither.
    const count = Math.round((2 + strength * 2) * Math.min(1, this.source.embers()));
    for (let i = 0; i < count; i++) this.add(particle("spark", x, y, rand(-2.5, 2.5), -rand(1.5, 4.5), rand(0.035, 0.065), rand(1, 2.3)));
  }

  steam(around: Rect) {
    for (let i = 0; i < STEAM_PUFFS; i++)
      this.add(particle("steam", around.x - 40 + Math.random() * (around.w + 80), around.y + Math.random() * 40, rand(-0.7, 0.7), -rand(1, 3.6), rand(0.006, 0.012), rand(8, 24)));
  }

  /** Points fly from the message box to the score along a curve, then `done` lands them. */
  fly(text: string, color: string, from: { x: number; y: number }, to: { x: number; y: number }, done: () => void) {
    if (!this.running) return done();
    this.flyers.push({ text, color, x0: from.x, y0: from.y, x1: to.x, y1: to.y, t: 0, frames: FLY_FRAMES, done });
  }

  private draw() {
    const { canvas, ctx } = this;
    if (!ctx) return;
    const heat = this.source.heat();
    const typing = this.source.typing();
    // With nothing hot or moving, clear once and leave the canvas and the page's layout alone.
    const idle = this.idle(heat, typing);
    if (idle && this.cleared) return;
    this.cleared = idle;
    if (idle) this.burn = 0;
    const { width, height, ratio } = fitCanvas(canvas);

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const box = this.source.box();
    if (box) this.burner(ctx, box, heat, typing, height);
    this.moveParticles(ctx);
    this.moveFlyers(ctx);
  }

  private idle(heat: number, typing: number): boolean {
    return heat < SIMMER_HEAT && typing < 0.02 && this.burn < 0.01 && !this.particles.length && !this.flyers.length;
  }

  private burner(ctx: CanvasRenderingContext2D, b: Rect, heat: number, rush: number, height: number) {
    const flames = this.source.flames();
    const embers = this.source.embers();
    // The burn stays 0 to 1; a taller fire only makes the tongues taller.
    const target = Math.max(rush, heat >= SIMMER_HEAT ? SIMMER : 0) * Math.min(1, flames);
    // Rises slowly and settles a little faster, so it builds with the typing and never pops in.
    this.burn += (target - this.burn) * (target > this.burn ? 0.035 : 0.05);
    const j = this.burn;
    if (j < GLOW_FROM) return;
    shimmer(ctx, b, j);
    if (j >= FLAMES_FROM) {
      const k = (j - FLAMES_FROM) / (1 - FLAMES_FROM);
      const tips = curtain(ctx, b, k * Math.max(1, flames));
      // Now and then a cinder breaks off a tongue's tip and drifts up.
      const tip = tips[Math.floor(Math.random() * tips.length)];
      if (tip && embers > 0 && Math.random() < (0.15 + k * 0.5) * embers) this.add(particle("ember", tip.x, tip.y, rand(-0.4, 0.4), -rand(0.8, 2), rand(0.012, 0.022), rand(0.8, 1.8)));
    }
    const embersFrom = embers > 1 ? EMBERS_FROM_RUSH_MORE : EMBERS_FROM_RUSH;
    if (embers > 0 && j >= embersFrom && Math.random() < (j - embersFrom) * 1.1 * embers)
      this.add(particle("ember", b.x - 30 + Math.random() * (b.w + 60), height + 4, rand(-0.15, 0.15), -rand(0.6, 1.7), rand(0.004, 0.008), rand(1, 2.6)));
  }

  private moveParticles(ctx: CanvasRenderingContext2D) {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const q = ps[i];
      if (!q) continue;
      drift(q);
      if (q.life <= 0) ps.splice(i, 1);
      else if (q.kind === "steam") drawSteam(ctx, q);
      else this.drawGlow(ctx, q);
    }
  }

  private drawGlow(ctx: CanvasRenderingContext2D, q: Particle) {
    ctx.globalCompositeOperation = "lighter";
    const img = q.kind === "spark" ? this.sprites.spark : q.life > 0.5 ? this.sprites.hot : this.sprites.warm;
    const size = q.r * 6;
    ctx.globalAlpha = Math.min(1, q.life);
    ctx.drawImage(img, q.x - size / 2, q.y - size / 2, size, size);
    ctx.globalAlpha = 1;
  }

  private moveFlyers(ctx: CanvasRenderingContext2D) {
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      if (!f) continue;
      f.t += 1;
      const u = Math.min(1, f.t / f.frames);
      const { x, y } = drawFlyer(ctx, f, u);
      if (Math.random() < 0.8) this.add(particle("spark", x, y, rand(-0.75, 0.75), rand(-0.75, 0.75), 0.06, 1.4));
      if (u >= 1) {
        this.flyers.splice(i, 1);
        f.done();
      }
    }
  }
}

/** Matches the canvas's pixels to its size on screen, for sharp drawing on any display. */
function fitCanvas(canvas: HTMLCanvasElement): { width: number; height: number; ratio: number } {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  return { width, height, ratio };
}

/** Heat shimmering off the top edge of the box: a soft half-ellipse, no hard edges. */
function shimmer(ctx: CanvasRenderingContext2D, b: Rect, j: number) {
  const rx = b.w / 2;
  const ry = 16 + j * 70;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.translate(b.x + rx, b.y);
  ctx.scale(1, ry / rx);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  glow.addColorStop(0, `rgba(255,120,30,${(0.06 + j * 0.22).toFixed(3)})`);
  glow.addColorStop(0.55, `rgba(255,60,30,${(j * 0.08).toFixed(3)})`);
  glow.addColorStop(1, "rgba(255,40,30,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, rx, Math.PI, 0);
  ctx.fill();
  ctx.restore();
}

/**
 * A row of flat, cartoon flame tongues standing on the box's top edge: three layers (red, orange,
 * a pale core), each tongue flickering and leaning on its own. Returns the tips, for cinders.
 */
function curtain(ctx: CanvasRenderingContext2D, b: Rect, k: number): { x: number; y: number }[] {
  const t = performance.now() / 1000;
  const left = b.x + 14;
  const right = b.x + b.w - 14;
  const base = b.y + 2;
  const tall = (14 + k * (MAX_FLAME_HEIGHT - 14)) * (0.9 + 0.1 * Math.sin(t * 2.3));
  const count = Math.max(2, Math.round((right - left) / TONGUE_GAP));
  const gap = (right - left) / count;
  const taper = (x: number) => smooth(Math.min(x - left, right - x) / EDGE_TAPER);
  const tips: { x: number; y: number }[] = [];

  ctx.save();
  // Nothing of the fire may cover what's typed in the box.
  ctx.beginPath();
  ctx.rect(b.x - 40, 0, b.w + 80, base + 1);
  ctx.clip();
  ctx.globalCompositeOperation = "lighter";
  FLAME_LAYERS.forEach((layer, li) => {
    const h = tall * layer.scale;
    ctx.fillStyle = layerFill(ctx, layer, base, h);
    // A blurred shadow redrawn every frame is too slow for Linux's web view.
    if (li === 0 && document.documentElement.dataset.os !== "linux") {
      ctx.shadowColor = "rgba(255,80,20,0.8)";
      ctx.shadowBlur = 10 + k * 18;
    } else ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(left, base);
    for (let i = 0; i <= count; i++) {
      const cx = left + i * gap + (li % 2 ? gap / 2 : 0);
      if (cx > right) break;
      const seed = i * 1.37 + layer.phase;
      // Each tongue grows and shrinks on its own beat, and leans as if in a draught.
      const flick = 0.45 + 0.35 * Math.sin(t * (5.1 + (i % 5) * 0.7) + seed * 2.1) + 0.2 * Math.sin(t * 11.7 + seed * 5.3);
      const height = h * taper(cx) * Math.max(0.15, flick);
      const tip = tongue(ctx, cx, base, height, gap, Math.sin(t * 3.2 + seed) * gap * 0.28, seed);
      if (li === 0 && height > 8) tips.push(tip);
    }
    ctx.lineTo(right, base);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
  return tips;
}

function layerFill(ctx: CanvasRenderingContext2D, layer: (typeof FLAME_LAYERS)[number], base: number, h: number): CanvasGradient {
  const fill = ctx.createLinearGradient(0, base, 0, base - h * 1.15);
  fill.addColorStop(0, `rgba(${layer.base},${layer.alpha})`);
  fill.addColorStop(0.55, `rgba(${layer.tip},${(layer.alpha * 0.75).toFixed(3)})`);
  fill.addColorStop(1, `rgba(${layer.tip},0)`);
  return fill;
}

/** One tongue on the current path: a round belly low down and a thin, curling tip, like a drawn flame rather than a spike. */
function tongue(ctx: CanvasRenderingContext2D, cx: number, base: number, height: number, gap: number, lean: number, seed: number): { x: number; y: number } {
  const half = gap * (0.62 + 0.1 * Math.sin(seed));
  const tipX = cx + lean;
  const tipY = base - height;
  ctx.lineTo(cx - half, base);
  ctx.bezierCurveTo(cx - half * 1.05, base - height * 0.38, cx - half * 0.15 + lean * 0.4, base - height * 0.62, tipX, tipY);
  ctx.bezierCurveTo(cx + half * 0.35 + lean * 0.3, base - height * 0.55, cx + half * 1.05, base - height * 0.3, cx + half, base);
  return { x: tipX, y: tipY };
}

/** One frame of a particle's motion: sparks fall, embers wander, steam spreads and slows. */
function drift(q: Particle) {
  q.x += q.vx;
  q.y += q.vy;
  q.life -= q.decay;
  if (q.kind === "spark") q.vy += 0.18;
  if (q.kind === "ember") q.vx += rand(-0.03, 0.03);
  if (q.kind === "steam") {
    q.r += 0.5;
    q.vy *= 0.985;
  }
}

function drawSteam(ctx: CanvasRenderingContext2D, q: Particle) {
  ctx.globalCompositeOperation = "source-over";
  const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, q.r);
  g.addColorStop(0, `rgba(235,225,215,${(q.life * 0.16).toFixed(3)})`);
  g.addColorStop(1, "rgba(235,225,215,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
  ctx.fill();
}

/** Draws a flyer `u` (0 to 1) of the way along its arc, shrinking as it goes; returns where it is. */
function drawFlyer(ctx: CanvasRenderingContext2D, f: Flyer, u: number): { x: number; y: number } {
  const e = easeInOut(u);
  const x = quadBezier(f.x0, (f.x0 + f.x1) / 2, f.x1, e);
  const y = quadBezier(f.y0, Math.min(f.y0, f.y1) - 120, f.y1, e);
  const scale = 1.25 - 0.65 * e;
  ctx.globalCompositeOperation = "source-over";
  ctx.font = `900 ${Math.round(30 * scale)}px "Inter Variable", Inter, sans-serif`;
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#0A0908";
  ctx.strokeText(f.text, x, y);
  ctx.fillStyle = f.color;
  ctx.fillText(f.text, x, y);
  return { x, y };
}

const easeInOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const quadBezier = (from: number, via: number, to: number, e: number) => (1 - e) * (1 - e) * from + 2 * (1 - e) * e * via + e * e * to;

function sprite(rgb: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = SPRITE_SIZE;
  const g = c.getContext("2d");
  if (g) {
    const half = SPRITE_SIZE / 2;
    const fill = g.createRadialGradient(half, half, 0, half, half, half);
    fill.addColorStop(0, `rgba(${rgb},1)`);
    fill.addColorStop(0.35, `rgba(${rgb},0.55)`);
    fill.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = fill;
    g.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  }
  return c;
}

/** 0 below 0, 1 above 1, an S-curve between. */
const smooth = (u: number) => {
  const v = Math.max(0, Math.min(1, u));
  return v * v * (3 - 2 * v);
};

export const prefersReducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
