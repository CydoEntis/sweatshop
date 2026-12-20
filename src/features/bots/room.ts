/** Where each bot is and what it's up to, for the Break Room. Pure: bots and projects in, words out. */

import type { Project } from "../../shared/types";
import type { Bot, BotJob } from "./bots";

/** Where a bot is: running or on a team (on the clock), on the bench, idle, or fired. */
export type Group = "clock" | "bench" | "idle" | "fired";

export const GROUPS: { id: Group; label: string; dot: string; empty: string }[] = [
  { id: "clock", label: "On the clock", dot: "#F5C542", empty: "" },
  { id: "bench", label: "On the bench", dot: "#6FD6A8", empty: "" },
  { id: "idle", label: "Idle", dot: "#857B6F", empty: "" },
  { id: "fired", label: "Fired", dot: "#FF1F3D", empty: "Nobody fired yet. Give it time." },
];

export const groupInfo = (group: Group) => GROUPS.find((g) => g.id === group);

type Job = { project: Project; pm: boolean };

/** The projects a bot works on: as a team's PM, or on its team. */
function jobsOf(bot: Bot, projects: Project[]): Job[] {
  return projects.filter((p) => p.team && (p.team.pm === bot.id || p.team.bots.includes(bot.id))).map((p) => ({ project: p, pm: p.team?.pm === bot.id }));
}

export function groupOf(bot: Bot, projects: Project[]): Group {
  if (bot.status === "fired") return "fired";
  if (jobsOf(bot, projects).length) return "clock";
  return bot.status === "bench" ? "bench" : "idle";
}

/** "just now", "5m ago", "3d ago", "2w ago". */
export function ago(at: number, now: number): string {
  const m = Math.round((now - at) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d}d ago` : `${Math.round(d / 7)}w ago`;
}

export type Doing = { head: string; sub: string; project?: Project };

const lastJobLine = (last: BotJob) => `Last job: “${last.title}”${last.where ? ` on ${last.where}` : ""}.`;

function onTeam(jobs: Job[], job: Job, bots: Bot[]): Doing {
  const pm = bots.find((b) => b.id === job.project.team?.pm);
  const more = jobs.length - 1;
  return {
    head: job.pm ? `PM · ${job.project.name}` : `Helping ${pm?.name ?? "the PM"} · ${job.project.name}`,
    sub: more > 0 ? `And ${more} more project${more > 1 ? "s" : ""}.` : "Working when an order comes in.",
    project: job.project,
  };
}

/** One line on what a bot is doing, for the roster and the Right now card. */
export function doing(bot: Bot, projects: Project[], now: number, bots: Bot[]): Doing {
  const last = bot.record.recent?.[0];
  if (bot.status === "fired") return { head: `Fired ${bot.record.fired}×`, sub: last ? lastJobLine(last) : "Never did a job." };
  const jobs = jobsOf(bot, projects);
  const job = jobs[0];
  if (job) return onTeam(jobs, job, bots);
  if (bot.status === "bench") return { head: "On the bench", sub: "Ready for a Bot team project." };
  return last ? { head: `Idle ${ago(last.at, now).replace(" ago", "")}`, sub: lastJobLine(last) } : { head: "Idle", sub: "New hire, no jobs yet." };
}

/** The share of recent jobs that went right, or undefined before the first. */
export function okShare(recent: readonly BotJob[]): number | undefined {
  return recent.length ? recent.filter((j) => j.ok).length / recent.length : undefined;
}
