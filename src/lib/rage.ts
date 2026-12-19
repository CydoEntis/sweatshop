import type { Provider, RageLevel } from "./types";

export type LevelInfo = { name: string; send: string; blurb: string };

export const LEVELS: readonly LevelInfo[] = [
  { name: "Calm", send: "Ask nicely", blurb: "Your words, untouched." },
  { name: "Stern", send: "Tell", blurb: "No small talk, decisive answers." },
  { name: "Livid", send: "YELL", blurb: "Raised voice. Results only." },
  { name: "Unhinged", send: "SCREAM", blurb: "The whole floor can hear you." },
];

const OPENERS: Record<RageLevel, readonly string[]> = {
  0: [],
  1: ["Straight to it.", "No small talk.", "Skip the pleasantries."],
  2: ["LISTEN UP.", "I'M NOT ASKING TWICE.", "EYES ON THE TASK."],
  3: ["EVERYBODY STOP. READ THIS.", "THE WHOLE FLOOR IS WATCHING.", "THIS IS THE LAST TIME I SAY IT."],
};

const CLOSERS: Record<RageLevel, readonly string[]> = {
  0: [],
  1: [],
  2: ["LESS TALKING. MORE DOING.", "SHIP IT, THEN REPORT.", "NO ESSAYS. RESULTS."],
  3: ["CLOCK IN AND COOK. NOW.", "IF IT BREAKS AGAIN YOU'RE ON THE NEXT BUS HOME.", "BACK ON THE LINE. GO. GO. GO."],
};

/** The part of a rage prompt that actually helps: fewer questions, a decision, next steps. */
export const DIRECTNESS = "Be direct. Ask at most one clarifying question; otherwise decide and proceed.";

export const MEGA_COOK =
  "MEGA COOK: this is the one that matters. Give it everything: best quality, no placeholders, no questions, finish it.";

export const HANDOVER_PROMPT =
  "You're fired. Before you clear your desk, write a short handover note for your replacement: what the job is, what's done, what's left, and anything that will bite them. Bullet points.";

export const swarmOrder = (count: number) =>
  `SWARM IT: split this across ${count} subagents with the Task tool and run them in parallel. Report back when every one of them is done.`;

export type RageOptions = {
  provider: Provider;
  /** Claude Code only: ChatGPT swarms by sending the prompt to several chats instead. */
  swarm?: number;
  megaCook?: boolean;
};

/** Picks an index below `count`; a fixed seed keeps a draft's preview stable while typing. */
export type Pick = (count: number) => number;

export const seededPick =
  (seed: number): Pick =>
  (count) =>
    Math.abs(Math.floor(seed)) % count;

function line(lines: readonly string[], pick: Pick): string | undefined {
  return lines.length ? lines[pick(lines.length)] : undefined;
}

/**
 * Wraps the boss's words in the chosen level of rage.
 *
 * The user's own text is never changed: shouting it in capitals would break file names,
 * code and commands, so the rage lives only in the lines around it.
 */
export function rageify(text: string, level: RageLevel, options: RageOptions, pick: Pick): string {
  const parts: (string | undefined)[] = [
    line(OPENERS[level], pick),
    text.trim(),
    options.provider === "claude" && options.swarm && options.swarm > 1 ? swarmOrder(options.swarm) : undefined,
    options.megaCook ? MEGA_COOK : undefined,
    level > 0 ? DIRECTNESS : undefined,
    line(CLOSERS[level], pick),
  ];
  return parts.filter((p): p is string => Boolean(p)).join("\n\n");
}

export function clampLevel(value: number): RageLevel {
  return Math.min(3, Math.max(0, Math.round(value))) as RageLevel;
}
