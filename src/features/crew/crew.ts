import { compactNumber, firstLine } from "../../shared/format";
import type { Helper, HelperStatus, Project, Reply } from "../../shared/types";
import { bossTag, helperTag } from "./names";

export const STATUS_COLOR: Record<HelperStatus, string> = {
  working: "#F5C542",
  done: "#6FD6A8",
  failed: "#FF3D3D",
  home: "#BFD8FF",
  stopped: "#FF9F1C",
  promoted: "#F2C94C",
  slipped: "#FF6B57",
};

export const STATUS_WORD: Record<HelperStatus, string> = {
  working: "working",
  done: "done",
  failed: "failed",
  home: "sent home",
  stopped: "stopped",
  promoted: "promoted",
  slipped: "cleared",
};

/** A helper's status in words: a fired one is "fired", not "sent home". */
export const statusWord = (h: Helper) => (h.fired && h.status === "home" ? "fired" : STATUS_WORD[h.status]);

/** The class a helper's status colours by; "fired" borrows the stopped orange. */
export const statusClass = (h: Helper) => (h.fired && h.status === "home" ? "fired" : h.status);

/** A working helper the boss can fire right now: not already on its way out. */
export const canStopHelper = (h: Helper) => h.status === "working" && !h.firing && !h.look;

/** Finished helpers the boss can clear from the bar. */
export const canSlip = (h: Helper) => ["done", "failed", "home", "stopped", "promoted"].includes(h.status);

/** A helper that ended without finishing its job and the boss hasn't dealt with it yet. */
export const needsLook = (h: Helper) => h.status === "stopped" || h.status === "failed";

/** What happened to a stopped helper, in words that say who or what stopped it. */
export function stopLine(h: Helper): string {
  if (h.cutOff) return `Cut off, unfinished: ${h.reason ?? "the run ended while it was still working"}.`;
  return h.reason ? `Stopped by the agent: ${h.reason}` : "Stopped by the agent, which gave no reason.";
}

/** One warning line per helper that ended badly, for the reply it belongs to. */
export function troubleLine(h: Helper): string {
  const job = `Its job "${firstLine(h.task)}" is unfinished.`;
  if (h.status === "stopped") {
    const why = h.cutOff ? `was cut off: ${h.reason ?? "still working when the run ended"}` : `stopped before finishing${h.reason ? `: ${h.reason}` : " (the agent gave no reason)"}`;
    return `${h.badge} ${why}. ${job}`;
  }
  const said = h.result ? `: ${firstLine(h.result)}` : "";
  return `${h.badge} failed${said}. ${job}`;
}

/** The message-box words that hand a troubled helper's job back to the foreman. */
export const pickUpWords = (h: Helper) => `Employee ${h.badge} ${h.status === "failed" ? "failed" : "stopped"}${h.reason ? `: ${h.reason}` : ""}. Its job was "${firstLine(h.task)}". Pick it up.`;

/** The reason a helper's tokens count as wasted, if they do. */
export function wasteReason(h: Helper, scrapped: boolean): "failed" | "stopped" | "shut up" | "fired" | "scrapped" | undefined {
  if (scrapped) return "scrapped";
  if (h.outcome === "failed") return "failed";
  if (h.outcome === "stopped") return "stopped";
  if (h.outcome === "home") return h.fired ? "fired" : "shut up";
  return undefined;
}

export const wasted = (h: Helper, scrapped: boolean) => (wasteReason(h, scrapped) ? h.tokens : 0);

/** A token rate older than this means the helper has gone quiet. */
const BURN_STALE_MS = 6000;

/** Tokens a second over the helper's last two token reports. */
export function burnRate(h: Helper, now: number): number {
  if (h.status !== "working" || now - h.tokensAt > BURN_STALE_MS || h.tokensAt <= h.prevAt) return 0;
  return ((h.tokens - h.prevTokens) * 1000) / (h.tokensAt - h.prevAt);
}

/** What the dock header says: the crew's token rate, "working" when helpers run but none has reported a rate lately, else "idle". */
export function dockPace(crew: Helper[], now: number): string {
  const burn = crew.reduce((sum, h) => sum + burnRate(h, now), 0);
  if (burn > 0) return `${compactNumber(Math.round(burn))} tok/s`;
  return crew.some((h) => h.status === "working") ? "working" : "idle";
}

export function elapsed(h: Helper, now: number): string {
  const seconds = Math.max(0, Math.round(((h.endedAt ?? now) - h.startedAt) / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

export type Grade = "A" | "B" | "C" | "D" | "F" | "–";

export const GRADE_COLOR: Record<Grade, string> = {
  A: "#6FD6A8",
  B: "#B8E07A",
  C: "#F5C542",
  D: "#FF9F1C",
  F: "#FF3D3D",
  "–": "#857B6F",
};

/**
 * Grades come from what an agent really reports: tokens. A helper who finished on fewer
 * tokens than the crew's average did well; one who burned far more did not. Nobody is graded
 * until they finish, because nobody knows how far along a working agent is.
 */
export function grade(h: Helper, crew: readonly Helper[]): Grade {
  if (h.outcome === "failed") return "F";
  if (h.status === "working" || h.outcome === "home" || h.outcome === "stopped" || !h.outcome) return "–";
  if (h.status === "promoted") return "A";
  const finished = crew.filter((c) => c.outcome === "done" && c.tokens > 0);
  const average = finished.reduce((sum, c) => sum + c.tokens, 0) / Math.max(1, finished.length);
  if (!average || !h.tokens) return "–";
  const ratio = h.tokens / average;
  if (ratio < 0.8) return "A";
  if (ratio < 1) return "B";
  if (ratio < 1.2) return "C";
  if (ratio < 1.45) return "D";
  return "F";
}

export function verdict(h: Helper, g: Grade): string {
  if (h.status === "working") return "Still on the clock";
  if (h.outcome === "home") return h.fired ? "Fired" : "Sent home";
  if (h.outcome === "stopped") return h.cutOff ? "Cut off. Unfinished" : "Stopped early";
  if (g === "F") return h.outcome === "failed" ? "Failed. Clear it?" : "Burning tokens. Clear it?";
  if (g === "D") return "Slow and pricey";
  if (g === "A") return "Carrying the team";
  return "";
}

/** The current shift: the latest reply, if it hired anyone. */
export function currentShift(project: Project): Reply | undefined {
  for (let i = project.messages.length - 1; i >= 0; i--) {
    const m = project.messages[i];
    if (m?.kind === "reply" && !m.handover) return m.crew.length ? m : undefined;
  }
  return undefined;
}

export function projectTokens(project: Project): { total: number; wasted: number } {
  return project.messages.reduce(
    (sum, m) => {
      if (m.kind !== "reply") return sum;
      for (const h of m.crew) {
        sum.total += h.tokens;
        sum.wasted += wasted(h, Boolean(m.scrapped));
      }
      return sum;
    },
    { total: project.tokens, wasted: 0 },
  );
}

export function findHelper(project: Project, helperId: string): { helper: Helper; reply: Reply } | undefined {
  for (const m of project.messages) {
    if (m.kind !== "reply") continue;
    const helper = m.crew.find((h) => h.id === helperId);
    if (helper) return { helper, reply: m };
  }
  return undefined;
}

/** "2 working · 3 done · 1 failed": a crew in one line, promoted helpers counted as done. */
export function crewSummary(crew: readonly Helper[]): string {
  const count = (...statuses: HelperStatus[]) => crew.filter((h) => statuses.includes(h.status)).length;
  const parts: [number, string][] = [
    [count("working"), "working"],
    [count("done", "promoted"), "done"],
    [count("failed"), "failed"],
    [count("stopped"), "stopped"],
    [crew.filter((h) => h.status === "home" && !h.fired).length, "sent home"],
    [crew.filter((h) => h.status === "home" && h.fired).length, "fired"],
  ];
  return parts
    .filter(([n]) => n > 0)
    .map(([n, word]) => `${n} ${word}`)
    .join(" · ");
}

/** What the floor's header says the shift is up to. */
export function shiftStatus(shift: Reply | undefined): string {
  if (!shift) return "Waiting for your order";
  const working = shift.crew.filter((h) => h.status === "working").length;
  if (working) return `Delegating · ${working} out on tasks`;
  if (!shift.done) return "Thinking";
  return `Collecting reports · ${shift.crew.filter((h) => h.outcome).length} of ${shift.crew.length} in`;
}

export type Chatter = { at: number; who: string; text: string; color: string };

const FEED_KEPT = 30;

/** Tasks handed out and reports handed back on a shift, newest first. */
export function floorChatter(shift: Reply): Chatter[] {
  const lines: Chatter[] = [];
  for (const h of shift.crew) {
    // Team bots carry a face; their boss is the PM bot, named as itself.
    const boss = bossTag(shift.who, Boolean(h.look));
    const tag = helperTag(h.badge);
    lines.push({ at: h.startedAt, who: `${boss} → ${tag}`, text: h.task, color: STATUS_COLOR.working });
    if (!h.endedAt) continue;
    if (h.outcome === "home") lines.push({ at: h.endedAt, who: tag, text: h.fired ? "was fired" : "went home", color: h.fired ? STATUS_COLOR.stopped : STATUS_COLOR.home });
    else if (h.outcome === "stopped") lines.push({ at: h.endedAt, who: tag, text: stopLine(h), color: STATUS_COLOR.stopped });
    else {
      const failed = h.outcome === "failed";
      lines.push({ at: h.endedAt, who: `${tag} → ${boss}`, text: h.result !== undefined ? firstLine(h.result) : failed ? "It failed." : "Done.", color: failed ? "#FF6B57" : STATUS_COLOR.done });
    }
  }
  return lines.sort((a, b) => b.at - a.at).slice(0, FEED_KEPT);
}
