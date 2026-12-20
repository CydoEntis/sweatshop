import type { Pull, PullPage } from "../../shared/api";
import type { FloorJob } from "../factory/line";

export type CheckState = "fail" | "running" | "pass" | "none";

/** One word for all of a pull request's checks: any failure wins, then anything still running. */
export function checkState({ passed, failed, running }: Pull["checks"]): CheckState {
  if (failed) return "fail";
  if (running) return "running";
  return passed ? "pass" : "none";
}

export const PULL_FILTERS = [
  { id: "all", name: "All" },
  { id: "factory", name: "Factory" },
  { id: "review", name: "Needs review" },
  { id: "failing", name: "Failing" },
  { id: "drafts", name: "Drafts" },
] as const;
export type PullFilter = (typeof PULL_FILTERS)[number]["id"];

/** The factory job that opened this pull request, matched by GitHub repo so a project on
 * another machine still finds the job on this one. */
export function jobFor(page: PullPage, pull: Pull, jobs: FloorJob[]): FloorJob | undefined {
  const web = `https://github.com/${page.repo}`.toLowerCase();
  return jobs.find(({ view, repo }) => repo.web?.toLowerCase() === web && view.job?.pr === pull.number);
}

export function filterPulls(page: PullPage, jobs: FloorJob[], filter: PullFilter): Pull[] {
  const keep: Record<PullFilter, (p: Pull) => boolean> = {
    all: () => true,
    factory: (p) => !!jobFor(page, p, jobs),
    review: (p) => !p.draft && p.review !== "approved" && p.review !== null,
    failing: (p) => checkState(p.checks) === "fail",
    drafts: (p) => p.draft,
  };
  return page.pulls.filter(keep[filter]);
}
