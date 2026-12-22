import { plural } from "../../shared/format";
import type { Helper, SessionEntry } from "../../shared/types";
import { pickUpWords, stopLine } from "./crew";

export type Step = Extract<SessionEntry, { kind: "step" }>;

/** A path as the repository shows it: the project folder and a helper's worktree root are cut off, and no path starts at /home. */
export function repoPath(path: string, folder: string): string {
  let p = path.trim();
  const root = folder.replace(/[\\/]+$/, "");
  if (root && p.startsWith(`${root}/`)) p = p.slice(root.length + 1);
  else p = p.replace(/^.*?\.?worktrees[\\/][^\\/]+[\\/]/, "");
  p = p.replace(/^\.\//, "");
  return p.replace(/^\/home\/[^/]+\//, "~/");
}

/** Where a path's folder ends and its file name begins; the folder keeps its trailing slash. */
export function splitFile(path: string): { dir: string; name: string } {
  const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1;
  return { dir: path.slice(0, at), name: path.slice(at) };
}

const SETUP = /^\s*(?:(?:\.|source)\s+\S+\s*(?:;|&&)|cd\s+\S+\s*(?:&&|;))\s*/;

/** What a command really ran: environment setup and a leading `cd` are hidden, and worktree paths made relative. */
export function cleanCommand(command: string, folder: string): string {
  let rest = command;
  for (let next = rest.replace(SETUP, ""); next !== rest; next = rest.replace(SETUP, "")) rest = next;
  const root = folder.replace(/[\\/]+$/, "");
  if (root) rest = rest.split(`${root}/`).join("");
  return rest.replace(/\/[^\s"']*?\.?worktrees\/[^\s/"']+\//g, "").replace(/\/home\/[^/\s]+\//g, "~/");
}

export type DiffRow = { n: number; sign: "+" | "−"; text: string };

/** The changed lines the agent sent ("+ x" / "- y") as numbered rows for the code box. */
export function diffRows(diff: readonly string[]): DiffRow[] {
  return diff.map((line, i) => ({ n: i + 1, sign: line.startsWith("+") ? "+" : "−", text: line.slice(2) }));
}

export function lineCounts(diff: readonly string[]): { added: number; removed: number } {
  const added = diff.filter((l) => l.startsWith("+")).length;
  return { added, removed: diff.length - added };
}

export type OutputTone = "good" | "bad" | "plain";

const GOOD = /(?:✓|✔|\bpass(?:ed|ing)?\b|\bok\b)/i;
const BAD = /(?:✗|✘|×|\bfail(?:ed|ing|ure)?\b|\berror\b|\bFAIL\b)/i;

/** A line of command output coloured by what it says: passes green, failures red. */
export const outputTone = (line: string): OutputTone => (BAD.test(line) ? "bad" : GOOD.test(line) ? "good" : "plain");

export type Action =
  | { type: "fold"; label: string; names: string[]; steps: Step[] }
  | { type: "edit"; verb: "Edited" | "Fixed" | "Wrote"; path: string; added: number; removed: number; diff: DiffRow[]; failed: boolean }
  | { type: "run"; command: string; state: "running" | "passed" | "failed"; output: string[] }
  | { type: "other"; verb: string; target: string };

export type ChatMessage = { id: string; text?: string; action?: Action };

const isLook = (s: Step) => s.verb === "Read" || s.verb === "Search";

/** "Read 6 files, searched 2 times", from a run of reads and searches. */
export function foldLabel(steps: readonly Step[]): string {
  const reads = steps.filter((s) => s.verb === "Read").length;
  const searches = steps.length - reads;
  const parts = [reads && `read ${plural(reads, "file")}`, searches && `searched ${plural(searches, "time")}`].filter(Boolean) as string[];
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function action(step: Step, folder: string, afterFailure: boolean): Action {
  switch (step.verb) {
    case "Edit":
    case "Write": {
      const { added, removed } = lineCounts(step.diff);
      const verb = step.verb === "Write" ? "Wrote" : afterFailure ? "Fixed" : "Edited";
      return { type: "edit", verb, path: repoPath(step.target, folder), added, removed, diff: diffRows(step.diff), failed: Boolean(step.failed) };
    }
    case "Run":
      return { type: "run", command: cleanCommand(step.target, folder), state: !step.done ? "running" : step.failed ? "failed" : "passed", output: step.output ? step.output.split("\n") : [] };
    case "Read":
    case "Search":
      return { type: "fold", label: foldLabel([step]), names: [step.verb === "Read" ? repoPath(step.target, folder) : step.target], steps: [step] };
    case "Fetch":
      return { type: "other", verb: "Fetched", target: step.target };
    default:
      return { type: "other", verb: "Used", target: step.target };
  }
}

/** A helper's log as chat messages: each step's reason (the words just before it) over its action, with runs of reads folded into one. */
export function chatMessages(log: readonly SessionEntry[], folder: string): ChatMessage[] {
  const out: ChatMessage[] = [];
  let reason: string | undefined;
  let failedBefore = false;
  const say = () => {
    if (reason !== undefined) out.push({ id: `t${out.length}`, text: reason });
    reason = undefined;
  };
  for (const e of log) {
    if (e.kind === "thought") {
      say();
      reason = e.text;
      continue;
    }
    const last = out.at(-1);
    if (reason === undefined && isLook(e) && last?.action?.type === "fold" && last.action.steps.every(isLook)) {
      const steps = [...last.action.steps, e];
      last.action = { type: "fold", label: foldLabel(steps), names: steps.map((s) => (s.verb === "Read" ? repoPath(s.target, folder) : s.target)), steps };
    } else {
      out.push({ id: e.callId, text: reason, action: action(e, folder, failedBefore) });
    }
    reason = undefined;
    failedBefore = e.verb === "Run" && Boolean(e.failed);
  }
  say();
  return out;
}

export type FileChange = { path: string; added: number; removed: number; diff: DiffRow[] };

/** One block per file the helper edited or wrote, its edits one after the other. */
export function changedFiles(log: readonly SessionEntry[], folder: string): FileChange[] {
  const byPath = new Map<string, string[]>();
  for (const e of log) {
    if (e.kind !== "step" || (e.verb !== "Edit" && e.verb !== "Write") || e.failed) continue;
    const path = repoPath(e.target, folder);
    byPath.set(path, [...(byPath.get(path) ?? []), ...e.diff]);
  }
  return [...byPath].map(([path, diff]) => ({ path, ...lineCounts(diff), diff: diffRows(diff) }));
}

const CHECK = /\b(test|tests|vitest|jest|pytest|lint|eslint|typecheck|tsc|build|check|clippy|cargo test)\b/;

/** The checks the helper ran: test, lint, build and the like, with how each ended. */
export function checks(log: readonly SessionEntry[], folder: string): { command: string; passed: boolean }[] {
  const seen = new Map<string, boolean>();
  for (const e of log) {
    if (e.kind === "step" && e.verb === "Run" && e.done && CHECK.test(e.target)) seen.set(cleanCommand(e.target, folder), !e.failed);
  }
  return [...seen].map(([command, passed]) => ({ command, passed }));
}

/** 11m 09s, or 7s under a minute. */
export function duration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

export type Tone = "good" | "bad" | "warn" | "work" | "dim";

/** The header's status pill: its word and colour. */
export function statusPill(h: Helper): { word: string; tone: Tone } {
  switch (h.status) {
    case "working":
      return { word: "WORKING", tone: "work" };
    case "done":
    case "promoted":
      return { word: "DONE", tone: "good" };
    case "failed":
      return { word: "FAILED", tone: "bad" };
    case "home":
      return h.fired ? { word: "FIRED", tone: "warn" } : { word: "SENT HOME", tone: "warn" };
    case "stopped":
      return { word: "STOPPED", tone: "warn" };
    case "slipped":
      return { word: "CLEARED", tone: "dim" };
  }
}

/** The pill after the name on the report: how it ended, and how long it took. */
export function reportPill(h: Helper): { text: string; tone: Tone } | undefined {
  if (!h.outcome || h.endedAt === undefined) return undefined;
  const took = duration(h.endedAt - h.startedAt);
  switch (h.outcome) {
    case "done":
      return { text: `Finished in ${took}`, tone: "good" };
    case "failed":
      return { text: `Failed after ${took}`, tone: "bad" };
    case "home":
      return { text: `${h.fired ? "Fired" : "Sent home"} after ${took}`, tone: "warn" };
    case "stopped":
      return { text: `${h.cutOff ? "Cut off" : "Stopped"} after ${took}`, tone: "warn" };
  }
}

export type Report = { pill?: { text: string; tone: Tone }; why?: string; text?: string; askWords?: string };

/** The helper's last message: the outcome once, why it stopped when it did, its own report, and the words to hand a troubled job back. */
export function reportOf(h: Helper): Report | undefined {
  if (!h.outcome) return undefined;
  const why = h.outcome === "stopped" ? stopLine(h) : h.outcome === "home" ? (h.fired ? "You fired this employee, so it stopped right there." : "You said shut up, so this employee stopped here and went home.") : undefined;
  return { pill: reportPill(h), why, text: h.result?.trim() || undefined, askWords: h.outcome === "stopped" || h.outcome === "failed" ? pickUpWords(h) : undefined };
}

/** The message box's words when a note about a helper goes back to the foreman's chat. */
export function aboutHelper(h: Helper, typed: string): string {
  const task = h.task.split("\n")[0] ?? "";
  const who = /^\d+$/.test(h.badge) ? `#${h.badge}` : h.badge;
  return `About employee ${who} (${task}): ${typed.trim()}`;
}

/** "Helper #3304" for a numbered helper, the name itself for a named one. */
export const helperLabel = (badge: string) => (/^\d+$/.test(badge) ? `Employee #${badge}` : badge);

/** "Foreman 4417", or a team bot by its own name. */
export const hiredBy = (h: Helper) => (h.look ? h.boss : `Foreman ${h.boss}`);

/** The helper as the order line names it: "helper #3304", or its name. */
export const helperRef = (badge: string) => (/^\d+$/.test(badge) ? `employee #${badge}` : badge);
