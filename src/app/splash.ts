import mascot from "../assets/brand/mascot.png";
import wordmark from "../assets/brand/wordmark.png";
import "./splash.css";
import type { EffectsLevel } from "../shared/types";
import { holdMs, LEAVE_MS, launchPlan, STAGES, type LaunchPlan } from "./launch";
import { cracks, polygon, shards, type Point } from "./splashShape";

const EMBERS = 28;
const SVG = "http://www.w3.org/2000/svg";
/** The first hit cracks a third of the glass, the second the rest. */
const FIRST_HIT = 3;
const SKIP_POLL_MS = 40;

export type Splash = {
  /** Starts the show at this plan. Until then the logo sits dim, behind the glass. */
  play: (plan: LaunchPlan) => void;
  /** The line under the bar. */
  status: (text: string) => void;
  /** The app underneath is ready: clicks reach it, whatever the splash is still playing. */
  ready: () => void;
  /** Leaves once it has played its length (at once if skipped), and resolves when it's gone. */
  done: () => Promise<void>;
};

const el = (tag: string, className: string, parent: Element) => {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
};

/** A line's drawn length, which the crack animates the dash of (pathLength isn't reliable everywhere). */
const length = (line: Point[]) => line.reduce((sum, [x, y], i) => (i ? sum + Math.hypot(x - line[i - 1]![0], y - line[i - 1]![1]) : 0), 0);

const pause =(ms: number) => new Promise((r) => setTimeout(r, ms));

function buildCracks(stage: HTMLElement, plan: LaunchPlan) {
  const [width, height] = [window.innerWidth, window.innerHeight];
  const lines = cracks(width, height, plan.cracks, Math.random);
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "splash-cracks");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  for (const [i, line] of lines.entries()) {
    const path = document.createElementNS(SVG, "polyline");
    path.setAttribute("points", line.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "));
    path.setAttribute("class", i % FIRST_HIT === 0 ? "hit1" : "hit2");
    path.style.setProperty("--len", `${Math.ceil(length(line))}`);
    svg.append(path);
  }
  stage.append(svg);
  if (!plan.shards) return;
  const glass = el("div", "splash-glass", stage);
  for (const shard of shards(lines)) {
    const piece = el("div", "splash-shard", glass);
    const fly = 220 + Math.random() * 300;
    piece.style.clipPath = polygon(shard.points);
    piece.style.setProperty("--dx", `${Math.cos(shard.angle) * fly}px`);
    piece.style.setProperty("--dy", `${Math.sin(shard.angle) * fly}px`);
    piece.style.setProperty("--spin", `${(Math.random() - 0.5) * 40}deg`);
    piece.style.setProperty("--zoom", `${1.5 + Math.random() * 0.8}`);
  }
  for (let i = 0; i < EMBERS; i++) {
    const ember = el("i", "splash-ember", stage);
    const angle = Math.random() * Math.PI * 2;
    const fly = 140 + Math.random() * 420;
    ember.style.setProperty("--dx", `${Math.cos(angle) * fly}px`);
    ember.style.setProperty("--dy", `${Math.sin(angle) * fly - 60}px`);
    ember.style.setProperty("--size", `${2 + Math.random() * 5}px`);
    ember.style.animationDelay = `${Math.random() * 140}ms`;
  }
}

/**
 * The first thing on screen while the app loads: the logo dim behind a pane of glass that cracks
 * and shatters as it breaks out, by effects level. Plain DOM, so it shows before React and the
 * saves are ready. A click or key skips it; it never holds the app up.
 */
export function showSplash(host: HTMLElement): Splash {
  const started = performance.now();
  const root = el("div", "splash", host);
  root.setAttribute("role", "status");
  root.setAttribute("aria-label", "Sweatshop is starting");
  const stage = el("div", "splash-stage", root);
  el("div", "splash-glow", stage);
  const logo = el("div", "splash-logo", stage);
  const face = el("img", "splash-mascot", logo) as HTMLImageElement;
  face.src = mascot;
  face.alt = "";
  const word = el("img", "splash-word", logo) as HTMLImageElement;
  word.src = wordmark;
  word.alt = "";
  const bar = el("div", "splash-bar", root);
  el("i", "", bar);
  const line = el("span", "splash-status", root);
  line.textContent = STAGES.saves;
  el("span", "splash-skip", root).textContent = "Click or press any key to skip";
  el("div", "splash-edges", root);
  el("div", "splash-flash", root);

  let plan: LaunchPlan | undefined;
  let playedAt = started;
  let skipped = false;
  const skip = (e: Event) => {
    if (e instanceof KeyboardEvent && ["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    skipped = true;
  };
  window.addEventListener("pointerdown", skip);
  window.addEventListener("keydown", skip);

  return {
    play(next) {
      if (plan) return;
      plan = next;
      playedAt = performance.now();
      root.dataset.level = next.level;
      root.classList.toggle("fury", next.fury);
      root.style.setProperty("--ms", `${next.ms - LEAVE_MS}ms`);
      if (next.cracks) buildCracks(stage, next);
      if (next.stamp) el("div", "splash-stamp", stage).textContent = next.stamp;
      root.classList.toggle("shake", next.shake);
      root.classList.add("play");
    },
    status(text) {
      line.textContent = text;
    },
    ready() {
      root.classList.add("ready");
    },
    async done() {
      if (!plan) root.dataset.level = "off";
      // Polled, so a click during the show ends it at once.
      while (plan && holdMs(plan, performance.now() - playedAt, skipped) > 0) await pause(SKIP_POLL_MS);
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
      root.classList.add("leaving");
      await pause(skipped ? LEAVE_MS / 2 : LEAVE_MS);
      root.remove();
    },
  };
}

export const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Plays the launch at one level over whatever is open, then returns to it: the first-run Effects step. */
export async function previewLaunch(level: EffectsLevel) {
  const splash = showSplash(document.body);
  splash.status(STAGES.ready);
  splash.play(launchPlan(level, prefersReducedMotion()));
  splash.ready();
  await splash.done();
}
