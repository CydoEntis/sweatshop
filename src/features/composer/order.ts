import type { AgentSkill, Keys, Project } from "../../shared/types";
import { BUSY_PLACEHOLDER, LIVE_PLACEHOLDER, type Live } from "./live";
import { parseAgentCommand, parseCommand, suggest, suggestAgent, type Command, type Skill } from "./skills";

/** The agent's skills shown at once; typing narrows the rest down. */
const AGENT_SHOWN = 40;

/** A line in the skills menu: one of Sweatshop's own skills, or one of the agent's. */
export type Opt = { kind: "sweat"; skill: Skill } | { kind: "agent"; skill: AgentSkill };

export const optCmd = (o: Opt) => (o.kind === "sweat" ? o.skill.cmd : `/${o.skill.name}`);

/** The skills menu for a half-typed `/command`: Sweatshop's skills, then the agent's not already named. */
export function skillOptions(draft: string, agentSkills: readonly AgentSkill[]): Opt[] {
  const sweat = suggest(draft);
  const agent = suggestAgent(draft, agentSkills)
    .filter((a) => !sweat.some((s) => s.cmd === `/${a.name}`))
    .slice(0, AGENT_SHOWN);
  return [...sweat.map((skill) => ({ kind: "sweat" as const, skill })), ...agent.map((skill) => ({ kind: "agent" as const, skill }))];
}

export type AgentCall = { skill: AgentSkill; args: string };

/** What pressing send on the box does. */
type Submit =
  | { kind: "send"; words: string; agent?: AgentCall }
  | { kind: "toast"; text: string }
  | { kind: "btw"; question: string }
  | { kind: "compact"; focus: string }
  | ({ kind: "skill" } & Command);

/**
 * Sweatshop's own skills come first, then the agent's by exact name, then whatever the menu has
 * highlighted. Anything that isn't a command is an order.
 */
export function planSubmit(text: string, picked: Opt | undefined, agentSkills: readonly AgentSkill[]): Submit {
  const first = text.split(/\s/)[0] ?? "";
  const exact = parseCommand(text);
  if (!exact) return { kind: "send", words: text };
  if (exact === "unknown") {
    const agent = parseAgentCommand(text, agentSkills);
    if (agent) return { kind: "send", words: text, agent };
    if (picked?.kind === "agent") return { kind: "send", words: text, agent: { skill: picked.skill, args: text.slice(first.length).trim() } };
  }
  const command = exact === "unknown" && picked?.kind === "sweat" ? parseCommand(text, picked.skill) : exact;
  // `/src/app.ts is broken` is an order about a path, not a skill.
  if (command === "unknown" && first.indexOf("/", 1) > 0) return { kind: "send", words: text };
  if (command === "unknown" || !command) return { kind: "toast", text: `No skill called ${first}.` };
  if (command.skill.id === "compact") return { kind: "compact", focus: command.rest.trim() };
  if (command.skill.id !== "btw") return { kind: "skill", ...command };
  return command.rest ? { kind: "btw", question: command.rest } : { kind: "toast", text: "Type your question after /btw." };
}

/** Spoken words dropped in at the caret, with a space either side when the words around need one. */
export function insertWords(draft: string, at: number, text: string): string {
  const before = draft.slice(0, at);
  const after = draft.slice(at);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const tail = after && !/^\s/.test(after) ? " " : "";
  return `${before}${lead}${text}${tail}${after}`;
}

/** A quote lands under what's already typed, with an empty line to write on. */
export const withQuote = (draft: string, text: string) => `${draft.trim() ? `${draft.trimEnd()}\n\n` : ""}${text}\n\n`;

/** A line for the foreman, on its own line after what's already typed. */
export const withLine = (draft: string, line: string) => (draft.trim() ? `${draft.trimEnd()}\n${line}` : line);

type KeyPress = { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };

/** Ctrl+Shift+Enter (Cmd on a Mac) sends now: past the queue, stopping the foreman if it's busy. */
export function sendPress(e: KeyPress, sendKey: Keys["send"]): "now" | "send" | undefined {
  if (e.key !== "Enter") return undefined;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.shiftKey) return "now";
  const sends = sendKey === "modEnter" ? mod : !e.shiftKey && !mod;
  return sends ? "send" : undefined;
}

/** Typing a skill's name isn't anger; the order after it is. */
export const typingSkillName = (draft: string, key: string) => (draft.startsWith("/") && !/\s/.test(draft)) || (key === "/" && !draft);

export function placeholderFor(project: Project, fresh: boolean, whileBusy?: Live): string {
  const foreman = project.foreman;
  if (!foreman) return "Waiting for the new foreman…";
  if (whileBusy) return whileBusy.live ? LIVE_PLACEHOLDER : BUSY_PLACEHOLDER;
  if (fresh) return "What needs doing? Type an order, or / for skills…";
  if (project.bot) return `Talk to ${foreman.badge}, or type / for skills…`;
  if (project.team) return `Give ${foreman.badge} (PM) an order, or type / for skills…`;
  return "Give the foreman an order, or type / for skills…";
}
