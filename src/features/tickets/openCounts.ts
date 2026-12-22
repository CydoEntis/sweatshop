import { pullProblem } from "../pulls/pullProblems";
import type { Entry } from "./placeStore";

/** How many tickets are open at a place; `more` when the tracker only counted up to `count`. */
export type OpenCount = { count: number; more: boolean; at: number };

/** Counts are asked again after this long, or when the boss refreshes. */
export const COUNT_FRESH_MS = 5 * 60_000;

/** `42`, `1.2k`, `12k`, `1.2M`; with a `+` when it is only a floor. */
export function formatCount(count: number, more = false): string {
  const short = (n: number, unit: string) => `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10}${unit}`;
  const text = count < 1000 ? String(count) : count < 1_000_000 ? short(count / 1000, "k") : short(count / 1_000_000, "M");
  return more ? `${text}+` : text;
}

/** What a place's badge shows: a dash while it counts, a muted dot when it can't. */
export type Badge = { kind: "loading" } | { kind: "count"; text: string } | { kind: "failed"; why: string };

export function badgeFor(entry: Entry<OpenCount> | undefined): Badge {
  if (entry?.value) return { kind: "count", text: formatCount(entry.value.count, entry.value.more) };
  if (entry?.error) return { kind: "failed", why: countProblem(entry.error) };
  return { kind: "loading" };
}

/** One plain sentence for why a count failed, in the words the pull list uses. */
export function countProblem(error: string): string {
  switch (pullProblem(error)) {
    case "notGithub":
      return "This folder isn't on GitHub.";
    case "noRemote":
      return "This folder has no GitHub remote.";
    case "noGh":
      return "The GitHub CLI isn't installed.";
    case "signedOut":
      return "Not signed in. Run gh auth login for GitHub, or check the key in Settings.";
    case "notFound":
      return "The tracker can't see this place with your account.";
    case "rateLimit":
      return "The tracker is limiting requests right now.";
    case "offline":
      return "Couldn't reach the tracker.";
    case "other":
      return "Couldn't count the open tickets. Refresh to try again.";
  }
}

/** Whether a place's count needs asking: never asked, or older than five minutes. A failure is asked again on refresh only. */
export function countDue(entry: Entry<OpenCount> | undefined, now: number): boolean {
  if (!entry) return true;
  if (entry.loading || entry.error) return false;
  return !entry.value || now - entry.value.at > COUNT_FRESH_MS;
}

/** The sum of the counts that are in, and whether it is only a floor (some missing or capped). */
export function totalOf(entries: (Entry<OpenCount> | undefined)[]): { count: number; partial: boolean } {
  let count = 0;
  let partial = false;
  for (const e of entries) {
    if (!e?.value) partial = true;
    else {
      count += e.value.count;
      partial ||= e.value.more;
    }
  }
  return { count, partial };
}
