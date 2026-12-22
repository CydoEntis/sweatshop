import type { Mods, RageLevel } from "../../shared/types";

type LevelInfo = {
  name: string;
  color: string;
  /** The stop button's name: it gets ruder as the floor heats up. */
  stop: string;
  /** What the foreman's face is doing, for the top bar and the floor. */
  mood: string;
  points: number;
  bonus: string;
};

/** The rage scale. Nobody picks a level: the heat on the floor decides it (see heat.ts). */
export const LEVELS: readonly [LevelInfo, LevelInfo, LevelInfo, LevelInfo] = [
  { name: "Calm", color: "#F5C542", stop: "Stop", mood: "is chilling", points: 50, bonus: "Asked nicely" },
  { name: "Stern", color: "#FF9F1C", stop: "Stop", mood: "is getting nervous", points: 150, bonus: "Stern" },
  { name: "Livid", color: "#FF5A1F", stop: "SHUT UP", mood: "is sweating", points: 400, bonus: "Livid" },
  { name: "UNHINGED", color: "#FF1F3D", stop: "SHUT UP", mood: "is hiding under the desk", points: 800, bonus: "Unhinged" },
];

/** The part of a rage prompt that actually helps: fewer questions, a decision, next steps. */
const DIRECT = "Be direct. Ask at most one question.";

/** What Sweatshop adds to an order at each level, on top of the boss's own words. */
const LINES: Record<RageLevel, readonly string[]> = {
  0: [],
  1: [DIRECT],
  2: [DIRECT, "NO EXCUSES. SHIP IT.", "THE WHOLE FLOOR IS WATCHING."],
  3: [
    DIRECT,
    "Do not apologise. Fix it.",
    "THE WHOLE FLOOR IS WATCHING.",
    "CLOCK IN AND COOK. NOW.",
    "ONE MORE RED TEST AND IT'S A PINK SLIP.",
  ],
};

export const MAX_SWARM = 16;
export const MIN_SWARM = 2;

/** How many helpers an order asks for: /maxswarm always means the most. */
export const swarmSize = (mods: Mods) => (mods.max ? MAX_SWARM : mods.swarm);

const swarmLine = (count: number) =>
  `SWARM: hire ${count} employees (subagents), give each one its own part of this, and run them in parallel. Report back when every one of them is done.`;

const MEGA_COOK = "MEGA COOK: this is the one that matters. Use maximum effort. No placeholders.";
const LET_IT_COOK = "Don't ask questions. Run until it's done.";
const OVERTIME =
  "OVERTIME: if an employee's task fails, put a new employee on it. Keep going until the tests pass.";

/** Every line Sweatshop adds to one order, in the order they are sent. */
export function addedLines(level: RageLevel, mods: Mods): string[] {
  const lines = [...LINES[level]];
  if (mods.swarm >= MIN_SWARM) lines.push(swarmLine(mods.swarm));
  if (mods.mega) lines.push(MEGA_COOK);
  if (mods.cook) lines.push(LET_IT_COOK);
  if (mods.overtime) lines.push(OVERTIME);
  return lines;
}

/**
 * The order as the foreman receives it: the boss's words untouched, then Sweatshop's lines.
 * The words are never shouted into capitals: that would break file names, code and commands.
 */
export function buildPrompt(words: string, added: readonly string[]): string {
  return [words.trim(), ...added].join("\n\n");
}

export const HANDOVER_PROMPT =
  "You're being replaced. Before you clear your desk, write a short handover note for the next foreman: what the job is, what's done, what's left, and anything that will bite them. Bullet points. Don't hire anyone for this.";

/** Goes ahead of the first order to an agent that took over the chat from another kind of agent. */
export const withRecap = (recap: string, order: string) =>
  `You're taking over this chat from another coding agent. Here's the conversation so far, oldest first:\n\n${recap}\n\n---\n\n${order}`;

/** Goes ahead of a new foreman's first order. */
export const withHandover = (note: string, order: string) =>
  `Handover note from the foreman you replaced:\n\n${note}\n\n---\n\n${order}`;
