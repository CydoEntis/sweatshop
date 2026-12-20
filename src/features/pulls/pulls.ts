import type { Pull, PullPage, RepoView } from "../../shared/api";
import type { Machine, Project } from "../../shared/types";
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

/** A folder whose pull requests are listed: a project's, a factory repo's, or both. */
export type PullSource = { key: string; name: string; folder: string; machine?: Machine; projectIds: string[]; factory: boolean };

const sourceKey = (folder: string, machine?: Machine) => `${machine?.id ?? "here"}:${folder}`;
const lastPart = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** Every git project and factory repo, one per folder, so worktree sessions of one repo ask once. */
export function pullSources(projects: Project[], repos: RepoView[]): PullSource[] {
  const out = new Map<string, PullSource>();
  for (const p of projects) {
    if (p.bot || p.noProject || !p.isRepo || !p.root) continue;
    const key = sourceKey(p.root, p.machine);
    const had = out.get(key);
    if (had) had.projectIds.push(p.id);
    else out.set(key, { key, name: lastPart(p.root), folder: p.root, machine: p.machine, projectIds: [p.id], factory: false });
  }
  for (const r of repos) {
    if (!r.web?.startsWith("https://github.com/")) continue;
    const key = sourceKey(r.settings.path);
    const had = out.get(key);
    if (had) had.factory = true;
    else out.set(key, { key, name: r.name, folder: r.settings.path, projectIds: [], factory: true });
  }
  return [...out.values()];
}

export type Loaded = { page?: PullPage; error?: string; loading: boolean; at: number };
export type PullRow = { pull: Pull; page: PullPage; source: PullSource; job?: FloorJob };

/** Every pull request once: two folders of one GitHub repo list the same ones. */
export function rowsOf(sources: PullSource[], loaded: Record<string, Loaded>, jobs: FloorJob[]): PullRow[] {
  const seen = new Set<string>();
  const rows: PullRow[] = [];
  for (const source of sources) {
    const page = loaded[source.key]?.page;
    if (!page) continue;
    for (const pull of page.pulls) {
      const id = `${page.repo.toLowerCase()}#${pull.number}`;
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push({ pull, page, source, job: jobFor(page, pull, jobs) });
    }
  }
  return rows;
}

/** Which pull requests the page shows: every project's, the factory's own, or one repo's. */
export type PullScope = { kind: "all" } | { kind: "factory" } | { kind: "repo"; repo: string };

export function inScope(rows: PullRow[], scope: PullScope): PullRow[] {
  if (scope.kind === "factory") return rows.filter((r) => r.job);
  if (scope.kind === "repo") return rows.filter((r) => r.page.repo === scope.repo);
  return rows;
}

const KEEP: Record<PullFilter, (r: PullRow) => boolean> = {
  all: () => true,
  factory: (r) => Boolean(r.job),
  review: ({ pull: p }) => p.state === "open" && !p.draft && p.review !== "approved" && p.review !== null,
  failing: ({ pull: p }) => checkState(p.checks) === "fail",
  drafts: ({ pull: p }) => p.draft,
};

export const filterRows = (rows: PullRow[], filter: PullFilter) => rows.filter(KEEP[filter]);

export const filterCounts = (rows: PullRow[]): Record<PullFilter, number> => Object.fromEntries(PULL_FILTERS.map((f) => [f.id, rows.filter(KEEP[f.id]).length])) as Record<PullFilter, number>;

/** Matches the number (with or without #), title, branch, a label, or the factory job's ticket. */
export function searchRows(rows: PullRow[], search: string): PullRow[] {
  const q = search.trim().toLowerCase().replace(/^#/, "");
  if (!q) return rows;
  return rows.filter(({ pull, job }) =>
    [String(pull.number), pull.title, pull.branch, ...pull.labels.map((l) => l.name), job?.view.job?.ticket.key ?? "", job?.view.job?.id ?? ""].some((s) => s.toLowerCase().includes(q)),
  );
}

export const PULL_SORTS = [
  { id: "updated", name: "Updated" },
  { id: "number", name: "Number" },
  { id: "size", name: "Size" },
] as const;
export type PullSort = (typeof PULL_SORTS)[number]["id"];

const time = (s: string | null) => (s ? Date.parse(s) || 0 : 0);
const SORT_VALUE: Record<PullSort, (p: Pull) => number> = { updated: (p) => time(p.updated), number: (p) => p.number, size: (p) => p.additions + p.deletions };

/** Newest, biggest or highest number first, unless `up`. */
export function sortRows(rows: PullRow[], sort: PullSort, up: boolean): PullRow[] {
  const value = SORT_VALUE[sort];
  return [...rows].sort((a, b) => (up ? 1 : -1) * (value(a.pull) - value(b.pull)));
}

/** What went wrong listing a folder's pull requests, so the page can say what to do. */
export type PullProblem = "notGithub" | "signedOut" | "noGh" | "offline" | "other";

export function pullProblem(error: string): PullProblem {
  const e = error.toLowerCase();
  if (e.includes("isn't on github")) return "notGithub";
  if (e.includes("gh isn't installed")) return "noGh";
  if (e.includes("gh auth login") || e.includes("not logged") || e.includes("authentication")) return "signedOut";
  if (e.includes("could not resolve") || e.includes("connect") || e.includes("timed out") || e.includes("network")) return "offline";
  return "other";
}

/** A project's open count for its badge, and whether any of them fail their checks. */
export function projectCounts(sources: PullSource[], loaded: Record<string, Loaded>): Record<string, { open: number; failing: boolean }> {
  const out: Record<string, { open: number; failing: boolean }> = {};
  for (const s of sources) {
    const pulls = loaded[s.key]?.page?.pulls.filter((p) => p.state === "open");
    if (!pulls) continue;
    const counts = { open: pulls.length, failing: pulls.some((p) => checkState(p.checks) === "fail") };
    for (const id of s.projectIds) out[id] = counts;
  }
  return out;
}
