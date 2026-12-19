import { useEffect, useRef } from "react";
import { onBurst, prefersReducedMotion, type Burst } from "../lib/fx";

/** Keeps the effect cheap on slower web views (Linux's especially): never more than this many at once. */
const MAX_PARTICLES = 280;
/** Embers start at Livid, flames at Unhinged (see LEVEL_FROM in heat.ts). */
const EMBERS_FROM = 50;
const FLAMES_FROM = 80;
const IDLE_CHECK_MS = 250;

type Kind = "ember" | "flame" | "spark" | "steam";
type Particle = { kind: Kind; x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; hue: number };

const rand = (min: number, max: number) => min + Math.random() * (max - min);

type Props = {
  /** Current heat, 0 to 100, read every frame so the furnace never re-renders React. */
  heat: () => number;
};

/**
 * The fire under the floor: embers drift up as the heat climbs, flames lick the composer
 * when it's scorching, keys throw sparks and the boiling point vents steam.
 */
export function Furnace({ heat }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || prefersReducedMotion()) return;

    const particles: Particle[] = [];
    let frame = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let last = performance.now();
    let emberDebt = 0;
    let flameDebt = 0;

    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      el.width = Math.round(el.clientWidth * ratio);
      el.height = Math.round(el.clientHeight * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const sizer = new ResizeObserver(resize);
    sizer.observe(el);
    resize();

    /** The composer's top edge in canvas coordinates, where flames and sparks start. */
    const composerEdge = () => {
      const box = el.getBoundingClientRect();
      const composer = el.parentElement?.querySelector(".composer")?.getBoundingClientRect();
      if (!composer) return { left: 0, right: box.width, top: box.height };
      return { left: composer.left - box.left, right: composer.right - box.left, top: composer.top - box.top };
    };

    const add = (p: Particle) => {
      if (particles.length < MAX_PARTICLES) particles.push(p);
    };

    const spawn = (kind: Kind) => {
      const edge = composerEdge();
      const w = el.clientWidth;
      const h = el.clientHeight;
      switch (kind) {
        case "ember":
          return add({ kind, x: rand(0, w), y: h + 4, vx: rand(-12, 12), vy: rand(-110, -45), age: 0, life: rand(1.6, 3.4), size: rand(1.2, 3.2), hue: rand(15, 45) });
        case "flame":
          return add({ kind, x: rand(edge.left + 10, edge.right - 10), y: edge.top + rand(4, 14), vx: rand(-10, 10), vy: rand(-150, -70), age: 0, life: rand(0.35, 0.8), size: rand(8, 20), hue: rand(5, 40) });
        case "spark":
          return add({ kind, x: rand(edge.left + 20, edge.right - 20), y: edge.top + 2, vx: rand(-160, 160), vy: rand(-320, -140), age: 0, life: rand(0.25, 0.55), size: rand(1, 2), hue: rand(40, 55) });
        case "steam":
          return add({ kind, x: rand(edge.left, edge.right), y: edge.top, vx: rand(-40, 40), vy: rand(-180, -60), age: 0, life: rand(1, 1.8), size: rand(18, 42), hue: 0 });
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const h = heat();
      if (particles.length === 0 && h <= EMBERS_FROM) {
        // Nothing to draw: check back a few times a second instead of every frame.
        ctx.clearRect(0, 0, el.clientWidth, el.clientHeight);
        idle = setTimeout(wake, IDLE_CHECK_MS);
        return;
      }

      emberDebt += h > EMBERS_FROM ? ((h - EMBERS_FROM) / (100 - EMBERS_FROM)) * 45 * dt : 0;
      flameDebt += h > FLAMES_FROM ? ((h - FLAMES_FROM) / (100 - FLAMES_FROM)) * 130 * dt : 0;
      for (; emberDebt >= 1; emberDebt--) spawn("ember");
      for (; flameDebt >= 1; flameDebt--) spawn("flame");

      ctx.clearRect(0, 0, el.clientWidth, el.clientHeight);
      ctx.globalCompositeOperation = "lighter";
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]!;
        p.age += dt;
        if (p.age >= p.life) {
          particles.splice(i, 1);
          continue;
        }
        const t = p.age / p.life;
        if (p.kind === "spark") p.vy += 700 * dt;
        p.x += (p.vx + (p.kind === "ember" ? Math.sin(now / 300 + p.y / 40) * 18 : 0)) * dt;
        p.y += p.vy * dt;
        if (p.kind === "spark") {
          ctx.strokeStyle = `hsla(${p.hue}, 100%, 70%, ${1 - t})`;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025);
          ctx.stroke();
          continue;
        }
        if (p.kind === "steam") {
          // Steam is soft-edged, so it gets a gradient; there are only a few dozen puffs at a time.
          const radius = p.size * (1 + t * 1.5);
          const puff = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
          puff.addColorStop(0, `hsla(30, 15%, 90%, ${0.16 * (1 - t)})`);
          puff.addColorStop(1, "hsla(30, 15%, 90%, 0)");
          ctx.globalCompositeOperation = "source-over";
          ctx.fillStyle = puff;
          ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
          ctx.globalCompositeOperation = "lighter";
          continue;
        }
        const radius = p.kind === "flame" ? p.size * (1 - t * 0.7) : p.size;
        const alpha = p.kind === "flame" ? 0.22 * (1 - t) : 0.9 * (1 - t);
        ctx.fillStyle = `hsla(${p.hue - t * 15}, 100%, ${p.kind === "flame" ? 55 : 62}%, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = requestAnimationFrame(tick);
    };
    const wake = () => {
      clearTimeout(idle);
      idle = undefined;
      cancelAnimationFrame(frame);
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    wake();

    const stopBursts = onBurst(({ kind, amount }: Burst) => {
      for (let i = 0; i < amount; i++) spawn(kind === "sparks" ? "spark" : "steam");
      if (idle !== undefined) wake();
    });

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      sizer.disconnect();
      stopBursts();
    };
  }, [heat]);

  return <canvas ref={canvas} className="furnace" aria-hidden />;
}
