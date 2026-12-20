/**
 * Bot teams: a PM bot runs the order and hands tasks to the other bots, and Sweatshop carries the
 * messages. The PM writes `assign` blocks; Sweatshop runs those bots side by side in the project
 * folder, then gives the PM their reports for the next round. Pure text in and out; no I/O.
 */

import { botPreamble, type Bot } from "./bots";

/** Rounds of hand-out-and-report one order may take, so a team can't loop on the boss's plan forever. */
export const MAX_ROUNDS = 3;
/** Bots on a team besides the PM. */
export const MAX_TEAM = 4;
/** A report longer than this reaches the PM cut short. */
const MAX_REPORT_CHARS = 6000;

export type Team = { pm: string; bots: string[] };
export type Assignment = { bot: Bot; task: string };
export type Report = { name: string; outcome: "done" | "failed" | "stopped"; text: string };

const ASSIGN_BLOCK = /```assign[^\n]*\n([\s\S]*?)```/g;

/**
 * The tasks a PM's reply hands out, matched to the team by name (case and spacing ignored). Two
 * tasks for one bot become one task, so a bot never runs twice at once. Names that aren't on the
 * team come back in `unknown`.
 */
export function parseAssignments(text: string, team: Bot[]): { assignments: Assignment[]; unknown: string[] } {
  const byName = new Map(team.map((b) => [squash(b.name), b]));
  const tasks = new Map<string, { bot: Bot; parts: string[] }>();
  const unknown: string[] = [];
  for (const m of text.matchAll(ASSIGN_BLOCK)) {
    const { to, task } = readAssignBlock(m[1] ?? "");
    if (!to || !task) continue;
    const bot = byName.get(squash(to));
    if (!bot) {
      unknown.push(to);
      continue;
    }
    const entry = tasks.get(bot.id) ?? { bot, parts: [] };
    entry.parts.push(task);
    tasks.set(bot.id, entry);
  }
  return { assignments: [...tasks.values()].map((t) => ({ bot: t.bot, task: t.parts.join("\n\nAlso:\n") })), unknown };
}

/** An assign block's fields: `to:` is one line; `task:` runs to the end of the block. */
export function readAssignBlock(body: string): { to?: string; task?: string } {
  const to = /^\s*to\s*:\s*(.+)$/im.exec(body)?.[1]?.trim();
  const task = /^\s*task\s*:\s*([\s\S]+)$/im.exec(body)?.[1]?.trim();
  return { to, task };
}

const squash = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** What the PM is told in the first message of its session: who it plays, who's on the team, how to hand out work. */
export function pmPreamble(pm: Bot, team: Bot[], notesPath?: string): string {
  const roster = team.map((b) => `- ${b.name} (${b.tag}): ${b.line || b.personality.slice(0, 120)}`).join("\n");
  return [
    botPreamble(pm, notesPath),
    "",
    `You're the PM of a bot team in Sweatshop. Your team:\n${roster}`,
    "You don't do the work yourself: you plan, hand out tasks, review the reports and answer the boss. Read files to plan and to review, but don't edit them, and don't use your own sub-agents for the team's work.",
    "To hand out work, end your reply with one block per task, exactly like this:",
    "```assign\nto: <a name from your team>\ntask: <one clear task, naming the files it owns>\n```",
    `Sweatshop runs the tasks at the same time in this folder and sends you the reports. Two bots must never edit the same file. You get up to ${MAX_ROUNDS} rounds per order. When nothing is left to hand out, give the boss your final answer with no assign blocks.`,
  ].join("\n");
}

/** A task for one bot. A bot new to this project gets its own preamble first. */
export function taskPrompt(bot: Bot, pmName: string, task: string, preamble: boolean, notesPath?: string): string {
  const intro = preamble ? `${botPreamble(bot, notesPath)}\n\n` : "";
  return `${intro}You're on ${pmName}'s team, working in this project folder. Your task from ${pmName}:\n\n${task}\n\nDo it yourself, without sub-agents, and only change the files the task is about. When you're done, reply with a short report for ${pmName}: what you did, what you found, and anything that failed.`;
}

/** The reports going back to the PM after a round. */
export function reportsPrompt(reports: Report[], round: number, unknown: string[] = []): string {
  const body = reports.map((r) => `### ${r.name}: ${r.outcome}\n\n${clip(r.text.trim()) || "(no report)"}`).join("\n\n");
  const missing = unknown.length ? `\n\nNot on your team, so nobody did their tasks: ${unknown.join(", ")}.` : "";
  const next =
    round < MAX_ROUNDS
      ? "Review the work (read the files if you need to). Hand out more work with assign blocks if something is left, or give the boss your final answer."
      : "That was the last round, so don't hand out more work: review it and give the boss your final answer.";
  return `Reports from your team (round ${round} of ${MAX_ROUNDS}):\n\n${body}${missing}\n\n${next}`;
}

const clip = (text: string) => (text.length > MAX_REPORT_CHARS ? `${text.slice(0, MAX_REPORT_CHARS)}\n…(cut short)` : text);

/** The team's bots that can still work, in roster order; undefined when the PM can't. */
export function activeTeam(team: Team, roster: Bot[]): { pm: Bot; bots: Bot[] } | undefined {
  const pm = roster.find((b) => b.id === team.pm && b.status !== "fired");
  if (!pm) return undefined;
  const bots = team.bots.map((id) => roster.find((b) => b.id === id)).filter((b): b is Bot => Boolean(b) && b?.status !== "fired" && b?.id !== pm.id);
  return { pm, bots };
}
