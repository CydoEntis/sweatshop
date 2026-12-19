import type { RageLevel } from "./types";

export type LevelInfo = { name: string; send: string; stop: string; blurb: string; arrive: string };

/** The rage scale. You don't pick a level: the heat you build up decides it (see heat.ts). */
export const LEVELS: readonly LevelInfo[] = [
  { name: "Calm", send: "Ask nicely", stop: "Stop", blurb: "Your words, untouched.", arrive: "Calm" },
  { name: "Stern", send: "Tell", stop: "Stop", blurb: "Adds one plain instruction.", arrive: "Getting stern" },
  { name: "Livid", send: "YELL", stop: "Shut up", blurb: "Two shouted lines on top.", arrive: "You're livid" },
  {
    name: "UNHINGED",
    send: "SCREAM",
    stop: "Shut up",
    blurb: "Three bigger shouted lines. The whole floor hears it.",
    arrive: "UNHINGED",
  },
];

const OPENERS: Record<RageLevel, readonly string[]> = {
  0: [],
  1: [],
  2: ["LISTEN UP.", "I'M NOT ASKING TWICE.", "EYES ON THE TASK."],
  3: ["EVERYBODY STOP. READ THIS.", "THE WHOLE FLOOR IS WATCHING.", "THIS IS THE LAST TIME I SAY IT."],
};

/** Unhinged's third shout, between the order and the sign-off. */
const MIDDLES: Record<RageLevel, readonly string[]> = {
  0: [],
  1: [],
  2: [],
  3: ["DO YOU HEAR ME?", "I SAID NOW.", "NOBODY GOES HOME UNTIL THIS WORKS."],
};

const CLOSERS: Record<RageLevel, readonly string[]> = {
  0: [],
  1: [],
  2: ["LESS TALKING. MORE DOING.", "SHIP IT, THEN REPORT.", "NO ESSAYS. RESULTS."],
  3: ["CLOCK IN AND COOK. NOW.", "IF IT BREAKS AGAIN YOU'RE ON THE NEXT BUS HOME.", "BACK ON THE LINE. GO. GO. GO."],
};

/** Every shouted line, for the ticker that runs across the floor at Livid and above. */
export const SHOUTS = [...OPENERS[2], ...CLOSERS[2], ...OPENERS[3], ...MIDDLES[3], ...CLOSERS[3]];

/** The part of a rage prompt that actually helps: fewer questions, a decision, next steps. */
export const DIRECTNESS = "Be direct. Ask at most one clarifying question; otherwise decide and proceed.";

export const MEGA_COOK =
  "MEGA COOK: this is the one that matters. Give it everything: best quality, no placeholders, no questions, finish it.";

export const HANDOVER_PROMPT =
  "You're fired. Before you clear your desk, write a short handover note for your replacement: what the job is, what's done, what's left, and anything that will bite them. Bullet points. Don't hire anyone for this.";

/** Goes ahead of a new foreman's first order. */
export const withHandover = (note: string, order: string) =>
  `Handover note from the foreman you replaced:\n\n${note}\n\n---\n\n${order}`;

export const swarmOrder = (count: number) =>
  `SWARM IT: hire ${count} subagents, give each one its own part of this, and run them in parallel. Report back when every one of them is done.`;

export type RageOptions = {
  /** How many helpers the foreman is told to hire. */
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
    line(MIDDLES[level], pick),
    options.swarm && options.swarm > 1 ? swarmOrder(options.swarm) : undefined,
    options.megaCook ? MEGA_COOK : undefined,
    level > 0 ? DIRECTNESS : undefined,
    line(CLOSERS[level], pick),
  ];
  return parts.filter((p): p is string => Boolean(p)).join("\n\n");
}

