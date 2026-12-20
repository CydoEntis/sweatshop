import { minSec, folderName, shortAgo } from "../../shared/format";
import type { Helper, Project, Reply } from "../../shared/types";
import type { Bot } from "../bots/bots";
import { currentShift, elapsed, STATUS_COLOR, STATUS_WORD } from "../crew/crew";
import { lastReply, runningReply, type SideBucket } from "./floor";

export const ONLINE = "#6FD6A8";
const DRAFT_COLOR = "#857B6F";
const NEEDS_COLOR = "#FF3D3D";
const IDLE_COLOR = "#5A4F43";
const JUST_NOW_MS = 60_000;
/** An opened card lists this many helpers before "+N more". */
export const ROWS_SHOWN = 5;

export const liveCrew = (p: Project) => (currentShift(p)?.crew ?? []).filter((h) => h.status !== "slipped");
export const crewColor = (h: Helper, rage: string) => (h.status === "working" ? rage : STATUS_COLOR[h.status]);
export const crewWord = (h: Helper, now: number) => (h.status === "working" ? elapsed(h, now) : STATUS_WORD[h.status].toLowerCase());

type CrewCount = { all: number; working: number; failed: number };

export function crewCount(crew: readonly Helper[]): CrewCount {
  return { all: crew.length, working: crew.filter((h) => h.status === "working").length, failed: crew.filter((h) => h.status === "failed").length };
}

/** The words beside a card's helper dots. */
export function crewSummary({ all, working, failed }: CrewCount): string {
  if (working) return `${working} working`;
  return failed ? `${failed} failed` : `${all} done`;
}

export function branchOf(p: Project): string | undefined {
  if (p.noProject || !p.isRepo) return undefined;
  return p.branch.mode === "stay" ? p.currentBranch : p.branch.branch || "new branch";
}

export const inWorktree = (p: Project) => p.branch.worktree && p.branch.mode !== "stay" && !p.noProject;
export const projectFolder = (p: Project) => (p.bot ? `Chat with ${p.name}` : p.noProject ? "No project" : folderName(p.root) || "No folder yet");

/** The hover card's headline: what the project is doing, in its colour. */
export function hoverStatus(p: Project, bucket: SideBucket, crew: CrewCount, rage: string): { text: string; color: string } {
  if (p.fresh) return { text: "Draft", color: DRAFT_COLOR };
  if (bucket === "working") return { text: crew.working ? `${crew.working} helper${crew.working === 1 ? "" : "s"} working` : "Foreman thinking", color: rage };
  if (bucket === "needs") return { text: crew.failed ? `Needs you · ${crew.failed} failed` : "Needs you · it hit an error", color: NEEDS_COLOR };
  return lastReply(p)?.done ? { text: "Done", color: ONLINE } : { text: "Idle", color: IDLE_COLOR };
}

/** How long the latest order has run, or how long ago it ended. */
export function hoverWhen(bucket: SideBucket, reply: Reply | undefined, now: number): string {
  if (bucket === "working" && reply?.startedAt !== undefined) return `running ${minSec(now - reply.startedAt)}`;
  if (reply?.endedAt === undefined) return "";
  return now - reply.endedAt < JUST_NOW_MS ? "just now" : `${shortAgo(now - reply.endedAt)} ago`;
}

/** Bots busy right now: in their own chat, as a team's PM, or on a task for one. */
export function busyBots(projects: readonly Project[], roster: readonly Bot[]): Set<string> {
  const busy = new Set<string>();
  const byName = new Map(roster.map((b) => [b.name, b.id]));
  for (const p of projects) {
    const running = runningReply(p);
    if (!running) continue;
    if (p.bot) busy.add(p.bot);
    if (p.team) busy.add(p.team.pm);
    for (const h of running.crew) {
      const id = h.look && h.status === "working" ? byName.get(h.badge) : undefined;
      if (id) busy.add(id);
    }
  }
  return busy;
}
