/**
 * The floor's fire, drawn on one canvas over the whole window: a burner along the top of the
 * message box that grows with the heat, embers from Livid up, sparks from angry keys, steam
 * at the boiling point, and points flying into the score.
 */

type Kind = "ember" | "flame" | "spark" | "steam";
type Particle = { kind: Kind; x: number; y: number; vx: number; vy: number; life: number; decay: number; r: number };
type Flyer = { text: string; color: string; x0: number; y0: number; x1: number; y1: number; t: number; frames: number; done: () => void };

export type Rect = { x: number; y: number; w: number; h: number };

export type FxSource = {
  /** 0 to 100. */
  heat: () => number;
  /** The message box, in canvas coordinates, or null when there isn't one. */
  box: () => Rect | null;
  /** 0 to 1: how recently and how angrily the boss typed, so the burner flares while typing. */
  typing: () => number;
};

/** Keeps the effect cheap on slower web views (Linux's especially). */
const MAX_PARTICLES = 700;
const EMBERS_FROM = 45;
/** Below this much burn the burner isn't drawn: a cold floor shows no fire at all. */
const BURNER_FADE_IN = 0.12;
/** With nothing hot or moving, the burner redraws at a third of the frame rate. */
const IDLE_FRAME_SKIP = 3;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

export class Fx {
  private particles: Particle[] = [];
  private flyers: Flyer[] = [];
  private frame = 0;
  private raf = 0;
  private burn = 0;
  private ctx: CanvasRenderingContext2D | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private source: FxSource,
  ) {
    this.ctx = canvas.getContext("2d");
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
    for (let i = 0; i < 4 + strength * 3; i++)
      this.add({ kind: "spark", x, y, vx: rand(-2.5, 2.5), vy: -rand(1.5, 4.5), life: 1, decay: rand(0.035, 0.065), r: rand(1, 2.3) });
  }

  steam(around: Rect) {
    for (let i = 0; i < 70; i++)
      this.add({
        kind: "steam",
        x: around.x - 40 + Math.random() * (around.w + 80),
        y: around.y + Math.random() * 40,
        vx: rand(-0.7, 0.7),
        vy: -rand(1, 3.6),
        life: 1,
        decay: rand(0.006, 0.012),
        r: rand(8, 24),
      });
  }

  /** Points fly from the message box to the score along a curve, then `done` lands them. */
  fly(text: string, color: string, from: { x: number; y: number }, to: { x: number; y: number }, done: () => void) {
    if (!this.running) return done();
    this.flyers.push({ text, color, x0: from.x, y0: from.y, x1: to.x, y1: to.y, t: 0, frames: 46, done });
  }

  private draw() {
    const { canvas, ctx } = this;
    if (!ctx) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const heat = this.source.heat();
    const typing = this.source.typing();
    this.frame++;
    const idle = heat < 2 && typing < 0.05 && !this.particles.length && !this.flyers.length;
    if (idle && this.frame % IDLE_FRAME_SKIP) return;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const box = this.source.box();
    if (box) this.burner(ctx, box, heat, typing, height);
    this.moveParticles(ctx);
    this.moveFlyers(ctx);
  }

  private burner(ctx: CanvasRenderingContext2D, b: Rect, heat: number, typing: number, height: number) {
    const target = Math.min(1, heat / 100 + typing * 0.2);
    this.burn += (target - this.burn) * 0.08;
    const j = this.burn;
    if (heat >= EMBERS_FROM && Math.random() < (heat >= 70 ? 0.5 : 0.25))
      this.add({ kind: "ember", x: b.x - 40 + Math.random() * (b.w + 80), y: height + 4, vx: rand(-0.15, 0.15), vy: -rand(0.5, 1.6), life: 1, decay: rand(0.004, 0.008), r: rand(1, 2.8) });

    // A cold floor shows nothing; the jets fade in with the first heat or angry key.
    const shown = Math.min(1, j / BURNER_FADE_IN);
    if (shown < 0.02) return;
    ctx.globalCompositeOperation = "lighter";
    for (let x = b.x + 22; x <= b.x + b.w - 22; x += 13) {
      const f = Math.random();
      const h = 4 + j * 16 + f * (2 + j * 10);
      const wave = 2.4 + j * 2.2;
      const grey = Math.max(0, 1 - j * 3.2);
      const c = j < 0.35 ? [150 + (105 * j) / 0.35, 140, 130 - (80 * j) / 0.35] : [255, 140 - (110 * (j - 0.35)) / 0.65, 50 - (10 * (j - 0.35)) / 0.65];
      ctx.fillStyle = `rgba(${c.map(Math.round).join(",")},${(((j < 0.2 ? 0.32 : 0.55) + f * 0.3) * shown).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(x - wave, b.y + 1);
      ctx.quadraticCurveTo(x + (f - 0.5) * 3, b.y - h * 1.7, x + wave, b.y + 1);
      ctx.closePath();
      ctx.fill();
      if (grey > 0.2) {
        ctx.fillStyle = `rgba(210,200,190,${(0.35 * grey * shown).toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(x - 1, b.y + 1);
        ctx.quadraticCurveTo(x, b.y - h * 0.8, x + 1, b.y + 1);
        ctx.fill();
      }
    }
    const flames = j < 0.25 ? 0 : Math.round(j * j * 9 + Math.random());
    for (let i = 0; i < flames; i++) {
      const side = Math.random() < 0.18;
      this.add(
        side
          ? { kind: "flame", x: Math.random() < 0.5 ? b.x + 2 : b.x + b.w - 2, y: b.y + Math.random() * b.h * 0.6, vx: rand(-0.3, 0.3), vy: -(0.6 + j * 1.8), life: 1, decay: rand(0.035, 0.065), r: 2 + j * 4 }
          : { kind: "flame", x: b.x + 16 + Math.random() * (b.w - 32), y: b.y + 1, vx: rand(-0.25, 0.25), vy: -(0.6 + j * 2.6 + Math.random()), life: 1, decay: rand(0.03, 0.06), r: 2 + j * 6 },
      );
    }
  }

  private moveParticles(ctx: CanvasRenderingContext2D) {
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const q = ps[i];
      if (!q) continue;
      q.x += q.vx;
      q.y += q.vy;
      q.life -= q.decay;
      if (q.kind === "spark") q.vy += 0.18;
      if (q.kind === "ember") q.vx += rand(-0.03, 0.03);
      if (q.kind === "steam") {
        q.r += 0.5;
        q.vy *= 0.985;
      }
      if (q.life <= 0) {
        ps.splice(i, 1);
        continue;
      }
      if (q.kind === "steam") {
        ctx.globalCompositeOperation = "source-over";
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, q.r);
        g.addColorStop(0, `rgba(235,225,215,${(q.life * 0.16).toFixed(3)})`);
        g.addColorStop(1, "rgba(235,225,215,0)");
        ctx.fillStyle = g;
      } else {
        ctx.globalCompositeOperation = "lighter";
        const c = q.kind === "flame" ? (q.life > 0.6 ? "255,200,80" : q.life > 0.3 ? "255,110,40" : "230,30,40") : q.kind === "spark" ? "255,225,130" : "255,130,50";
        ctx.fillStyle = `rgba(${c},${q.life.toFixed(3)})`;
      }
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.kind === "flame" ? Math.max(0.5, q.r * q.life) : q.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private moveFlyers(ctx: CanvasRenderingContext2D) {
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      if (!f) continue;
      f.t += 1;
      const u = Math.min(1, f.t / f.frames);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const cx = (f.x0 + f.x1) / 2;
      const cy = Math.min(f.y0, f.y1) - 120;
      const r = 1 - e;
      const x = r * r * f.x0 + 2 * r * e * cx + e * e * f.x1;
      const y = r * r * f.y0 + 2 * r * e * cy + e * e * f.y1;
      const scale = 1.25 - 0.65 * e;
      ctx.globalCompositeOperation = "source-over";
      ctx.font = `900 ${Math.round(30 * scale)}px "Archivo Variable", Archivo, Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#0A0908";
      ctx.strokeText(f.text, x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, x, y);
      if (Math.random() < 0.8) this.add({ kind: "spark", x, y, vx: rand(-0.75, 0.75), vy: rand(-0.75, 0.75), life: 1, decay: 0.06, r: 1.4 });
      if (u >= 1) {
        this.flyers.splice(i, 1);
        f.done();
      }
    }
  }
}

export const prefersReducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
