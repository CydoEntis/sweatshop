import type { EffectsLevel } from "../shared/types";
import mascot from "../assets/brand/mascot.png";
import wordmark from "../assets/brand/wordmark.png";
import "./splash.css";
import { cracks, polygon, shards } from "./splashShape";

/** How the splash plays: the wall breaking, or just the logo when motion is off. */
export type SplashMode = "burst" | "calm";

/** The wall cracks, then the mascot punches through; it never leaves before this. */
const BURST_MS = 1500;
const CALM_MS = 450;
const EXIT_MS = 320;
const CRACKS = 9;
const DUST = 26;

export type Splash = {
  /** Plays calmly instead, when the boss turned effects off. Only before it has broken through. */
  calm: () => void;
  /** Leaves once it has played through; the app underneath is ready. */
  done: () => Promise<void>;
};

const el = (tag: string, className: string, parent: Element) => {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
};

function buildWall(stage: HTMLElement, width: number, height: number) {
  const wall = el("div", "splash-wall", stage);
  const lines = cracks(width, height, CRACKS, Math.random);
  for (const shard of shards(lines)) {
    const piece = el("div", "splash-shard", wall);
    const spin = (Math.random() - 0.5) * 70;
    const fly = 260 + Math.random() * 260;
    piece.style.clipPath = polygon(shard.points);
    piece.style.setProperty("--dx", `${Math.cos(shard.angle) * fly}px`);
    piece.style.setProperty("--dy", `${Math.sin(shard.angle) * fly}px`);
    piece.style.setProperty("--spin", `${spin}deg`);
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "splash-cracks");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  for (const [i, line] of lines.entries()) {
    const path = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "polyline",
    );
    path.setAttribute(
      "points",
      line.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "),
    );
    path.style.animationDelay = `${(i % 3) * 40}ms`;
    svg.append(path);
  }
  wall.append(svg);
  for (let i = 0; i < DUST; i++) {
    const dust = el("i", "splash-dust", stage);
    const angle = Math.random() * Math.PI * 2;
    const fly = 120 + Math.random() * 380;
    dust.style.setProperty("--dx", `${Math.cos(angle) * fly}px`);
    dust.style.setProperty("--dy", `${Math.sin(angle) * fly}px`);
    dust.style.setProperty("--size", `${3 + Math.random() * 6}px`);
    dust.style.animationDelay = `${520 + Math.random() * 120}ms`;
  }
}

/**
 * The first thing on screen while the app loads: a wall that cracks and shatters as the mascot
 * punches through it. Plain DOM, so it shows before React and the saves are ready. A click or key
 * skips it.
 */
export function showSplash(host: HTMLElement, mode: SplashMode): Splash {
  const started = performance.now();
  let current = mode;
  const root = el("div", `splash ${mode}`, host);
  root.setAttribute("aria-hidden", "true");
  const stage = el("div", "splash-stage", root);
  el("div", "splash-glow", stage);
  const logo = el("div", "splash-logo", stage);
  const face = el("img", "splash-mascot", logo) as HTMLImageElement;
  face.src = mascot;
  face.alt = "";
  const word = el("img", "splash-word", logo) as HTMLImageElement;
  word.src = wordmark;
  word.alt = "";
  if (mode === "burst") buildWall(stage, window.innerWidth, window.innerHeight);
  el("div", "splash-flash", root);

  let skipped = false;
  const skip = () => {
    skipped = true;
  };
  window.addEventListener("pointerdown", skip, { once: true });
  window.addEventListener("keydown", skip, { once: true });

  return {
    calm() {
      if (current === "calm" || performance.now() - started > 400) return;
      current = "calm";
      root.className = "splash calm";
      root
        .querySelectorAll(".splash-wall, .splash-dust")
        .forEach((n) => n.remove());
    },
    async done() {
      const least = current === "burst" ? BURST_MS : CALM_MS;
      const left = least - (performance.now() - started);
      if (left > 0 && !skipped) await new Promise((r) => setTimeout(r, left));
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
      root.classList.add("leaving");
      await new Promise((r) => setTimeout(r, EXIT_MS));
      root.remove();
    },
  };
}

/** Plays the start-up animation again over the app, for the first-run setup's preview. */
export async function previewLaunch(effects: EffectsLevel): Promise<void> {
  const calm = effects === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  await showSplash(document.body, calm ? "calm" : "burst").done();
}
