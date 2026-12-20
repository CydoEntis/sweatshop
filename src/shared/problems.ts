import { useSyncExternalStore } from "react";
import { errorText, logProblem } from "./api";

/**
 * Something that went wrong, kept on screen until the boss dismisses it. The same problem again
 * counts up on its card instead of stacking a copy, so a failure that repeats on every save is
 * one card, not a wall of them.
 */
export type Problem = { id: string; title: string; detail: string; count: number; at: number };

const MAX_SHOWN = 4;

let problems: Problem[] = [];
let lastId = 0;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Writes to the log file; outside the desktop app (tests, the browser) the console is the log. */
export function logLine(message: string) {
  try {
    logProblem(message).catch((e: unknown) => console.warn("Sweatshop:", message, e));
  } catch (e) {
    console.warn("Sweatshop:", message, e);
  }
}

/** Puts `title` on screen with what went wrong, and in the log. */
export function reportError(title: string, error?: unknown) {
  const detail = error === undefined ? "" : errorText(error);
  const same = problems.find((p) => p.title === title && p.detail === detail);
  const at = Date.now();
  if (same) {
    problems = problems.map((p) => (p === same ? { ...p, count: p.count + 1, at } : p));
  } else {
    logLine(detail ? `${title}: ${detail}` : title);
    problems = [{ id: `pr${++lastId}`, title, detail, count: 1, at }, ...problems].slice(0, MAX_SHOWN);
  }
  changed();
}

export function dismissProblem(id: string) {
  problems = problems.filter((p) => p.id !== id);
  changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const problemsNow = () => problems;
export const useProblems = () => useSyncExternalStore(subscribe, problemsNow);

/** A problem as text to paste into a bug report. */
export const problemText = (p: Pick<Problem, "title" | "detail">) => (p.detail ? `${p.title}\n${p.detail}` : p.title);

/** Errors nobody caught: a bug, so the boss sees it and the log keeps it. */
export function watchUncaught(target: Window) {
  target.addEventListener("error", (e) => {
    if (BENIGN.test(e.message)) return;
    reportError("Something went wrong", e.error ?? e.message);
  });
  target.addEventListener("unhandledrejection", (e) => reportError("Something went wrong in the background", e.reason));
}

/** The browser reports this when a resize settles over two frames; nothing is broken. */
const BENIGN = /ResizeObserver loop/;

/** For tests. */
export function clearProblems() {
  problems = [];
  changed();
}
