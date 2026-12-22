import type { AgentSkill } from "../../shared/types";

export type SkillId =
  | "swarm"
  | "maxswarm"
  | "megacook"
  | "cook"
  | "overtime"
  | "shutup"
  | "report"
  | "review"
  | "warning"
  | "departments"
  | "scrap"
  | "cleanhouse"
  | "btw"
  | "compact"
  | "clear";

export type Skill = {
  id: SkillId;
  name: string;
  cmd: string;
  /** Heat the skill adds when used. */
  cost: number;
  /** A modifier sticks to the next order; anything else happens straight away. */
  mod: boolean;
  desc: string;
  icon: string;
};

export const SKILLS: readonly Skill[] = [
  { id: "swarm", name: "Swarm", cmd: "/swarm", cost: 6, mod: true, desc: "Foreman hires N employees", icon: "M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM6.5 20a5.5 5.5 0 0 1 11 0M7 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM21 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" },
  { id: "maxswarm", name: "Max swarm", cmd: "/maxswarm", cost: 15, mod: true, desc: "Swarm at the cap: 16", icon: "M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM6.5 21a5.5 5.5 0 0 1 11 0M12 1v3M4 4l2 2M20 4l-2 2" },
  { id: "megacook", name: "Mega cook", cmd: "/megacook", cost: 8, mod: true, desc: "This is the one that matters", icon: "M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5 1 1.5 1.5 2 2.5 2 0-3-1-5 .5-7z" },
  { id: "cook", name: "Let it cook", cmd: "/cook", cost: 5, mod: true, desc: "No questions, run until done", icon: "M4 11h16v3a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7zM8 7c0-1.5 1.5-1.5 1.5-3M12 7c0-1.5 1.5-1.5 1.5-3M16 7c0-1.5 1.5-1.5 1.5-3" },
  { id: "overtime", name: "Overtime", cmd: "/overtime", cost: 8, mod: true, desc: "Failed tasks get a new employee", icon: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2" },
  { id: "shutup", name: "Shut up", cmd: "/shutup", cost: 12, mod: false, desc: "Stops foreman and crew (Esc)", icon: "M8 3h8l5 5v8l-5 5H8l-5-5V8zM8 12h8" },
  { id: "report", name: "Report!", cmd: "/report", cost: 3, mod: false, desc: "Every employee shows what they're on", icon: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5" },
  { id: "review", name: "Performance review", cmd: "/review", cost: 6, mod: false, desc: "Best promoted, failures cleared", icon: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" },
  { id: "warning", name: "Last warning", cmd: "/warning", cost: 10, mod: false, desc: "Next failed shift = foreman fired", icon: "M12 3l10 18H2zM12 10v5M12 18v.5" },
  { id: "departments", name: "Departments", cmd: "/departments", cost: 4, mod: false, desc: "Crew grouped into teams", icon: "M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z" },
  { id: "scrap", name: "Scrap it", cmd: "/scrap", cost: 10, mod: false, desc: "Undo the last shift's changes", icon: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" },
  { id: "cleanhouse", name: "Clean house", cmd: "/cleanhouse", cost: 25, mod: false, desc: "Fire the foreman and the whole crew", icon: "M15 3l-4 8M6 11h10l-1.5 10h-7zM9.5 15v3M12.5 15v3" },
  { id: "btw", name: "By the way", cmd: "/btw", cost: 0, mod: false, desc: "Side question; the foreman keeps working", icon: "M4 5h16v11H9l-5 4zM12 8v3M12 13.5v.5" },
  { id: "compact", name: "Compact", cmd: "/compact", cost: 0, mod: false, desc: "Shorten this chat's memory; add words to keep", icon: "M4 8h16M4 16h16M12 4v4M12 20v-4M9 6l3 2 3-2M9 18l3-2 3 2" },
  { id: "clear", name: "Clear", cmd: "/clear", cost: 0, mod: false, desc: "Forget the session, no recap; the chat stays above a divider", icon: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6" },
];

/** The skills a half-typed `/command` could mean. */
export function suggest(draft: string): Skill[] {
  if (!draft.startsWith("/")) return [];
  const rest = draft.slice(1);
  // Once there's a space, the command is chosen; only /swarm takes a number after it.
  if (/\s/.test(rest.trim()) && !/^swarm\s*\d*$/i.test(rest)) return [];
  const query = rest.split(/\s/)[0]?.toLowerCase() ?? "";
  return SKILLS.filter((s) => s.cmd.slice(1).startsWith(query) || s.name.toLowerCase().includes(query));
}

export type Command = { skill: Skill; count?: number; rest: string };

/** `/swarm 6 add caching` is a skill, its number, and an order to send with it. */
export function parseCommand(draft: string, highlighted?: Skill): Command | "unknown" | undefined {
  const match = draft.trim().match(/^\/(\w+)(?:\s+(\d+))?\s*([\s\S]*)$/);
  if (!match) return undefined;
  const [, name = "", count, rest = ""] = match;
  const skill = SKILLS.find((s) => s.cmd === `/${name.toLowerCase()}`) ?? highlighted;
  if (!skill) return "unknown";
  return { skill, count: count ? Number(count) : undefined, rest: rest.trim() };
}

/** The agent's own skills a half-typed `/command` could mean. */
export function suggestAgent(draft: string, skills: readonly AgentSkill[]): AgentSkill[] {
  const m = /^\/([\w:.-]*)$/.exec(draft.trimEnd());
  if (!m) return [];
  const query = (m[1] ?? "").toLowerCase();
  const starts = skills.filter((s) => s.name.toLowerCase().startsWith(query));
  const within = skills.filter((s) => !s.name.toLowerCase().startsWith(query) && s.name.toLowerCase().includes(query));
  return [...starts, ...within];
}

/** `/code-review the auth module` calls the agent's own skill, when the agent has one by that name. */
export function parseAgentCommand(draft: string, skills: readonly AgentSkill[]): { skill: AgentSkill; args: string } | undefined {
  const m = /^\/([\w:.-]+)(?:\s+([\s\S]*))?$/.exec(draft.trim());
  if (!m) return undefined;
  const name = (m[1] ?? "").toLowerCase();
  const skill = skills.find((s) => s.name.toLowerCase() === name);
  return skill && { skill, args: (m[2] ?? "").trim() };
}

/** Departments, guessed from what a helper was asked to do. */
export function department(task: string): string {
  const t = task.toLowerCase();
  if (/test|spec|lint|check|verify|review|qa\b/.test(t)) return "QA";
  if (/doc|readme|comment|changelog|guide/.test(t)) return "Docs";
  if (/fix|bug|error|crash|broken|flak/.test(t)) return "Fixes";
  if (/ui|css|style|design|layout|icon|art/.test(t)) return "Design";
  return "Build";
}
