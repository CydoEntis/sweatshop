import { describe, expect, it } from "vitest";
import type { JobView, Pull, PullPage, RepoView } from "../../shared/api";
import type { Project } from "../../shared/types";
import type { FloorJob } from "../factory/line";
import { checkState, filterCounts, filterRows, inScope, jobFor, projectCounts, pullProblem, pullSources, rowsOf, searchRows, sortRows, type Loaded, type PullFilter } from "./pulls";

const pull = (number: number, more: Partial<Pull> = {}): Pull => ({
  number,
  title: `PR ${number}`,
  state: "open",
  branch: "b",
  base: "main",
  author: "cydo",
  bot: false,
  draft: false,
  checks: { passed: 1, failed: 0, running: 0 },
  review: "required",
  updated: null,
  url: null,
  labels: [],
  additions: 1,
  deletions: 0,
  files: 1,
  ...more,
});

const [p93, p94, p95] = [
  pull(93, { updated: "2026-12-01T00:00:00Z" }),
  pull(94, { draft: true, updated: "2026-12-03T00:00:00Z" }),
  pull(95, { checks: { passed: 2, failed: 1, running: 1 }, review: "approved", additions: 90 }),
];
const page: PullPage = { repo: "Cydo/Roads", more: false, pulls: [p93, p94, p95] };
const job = (pr: number, web: string | null): FloorJob => ({ view: { job: { pr, id: `job-${pr}`, ticket: { key: `ENG-${pr}` } } } as unknown as JobView, repo: { web } as RepoView });
const project = (id: string, root: string, more: Partial<Project> = {}) => ({ id, root, isRepo: true, noProject: false, ...more }) as Project;
const repoView = (path: string, web: string | null) => ({ settings: { path }, name: path, web }) as RepoView;

describe("pull requests", () => {
  it("sum their checks up in one word", () => {
    expect(checkState({ passed: 3, failed: 1, running: 2 })).toBe("fail");
    expect(checkState({ passed: 3, failed: 0, running: 2 })).toBe("running");
    expect(checkState({ passed: 3, failed: 0, running: 0 })).toBe("pass");
    expect(checkState({ passed: 0, failed: 0, running: 0 })).toBe("none");
  });

  it("find the factory job that opened them, by GitHub repo", () => {
    const jobs = [job(93, "https://github.com/cydo/roads"), job(94, "https://github.com/cydo/other")];
    expect(jobFor(page, p93, jobs)).toBe(jobs[0]);
    expect(jobFor(page, p94, jobs)).toBeUndefined();
  });

  it("are listed once per folder, projects and factory repos together", () => {
    const sources = pullSources(
      [project("a", "/r"), project("b", "/r"), project("c", "/x", { bot: "intern" }), project("d", "/y", { isRepo: false })],
      [repoView("/r", "https://github.com/cydo/roads"), repoView("/f", "https://github.com/cydo/f"), repoView("/g", null)],
    );
    expect(sources.map((s) => [s.folder, s.projectIds, s.factory])).toEqual([
      ["/r", ["a", "b"], true],
      ["/f", [], true],
    ]);
  });

  const sources = pullSources([project("a", "/r"), project("b", "/wt")], []);
  const loaded: Record<string, Loaded> = Object.fromEntries(sources.map((s) => [s.key, { page, loading: false, at: 0 }]));
  const jobs = [job(93, "https://github.com/cydo/roads")];
  const rows = rowsOf(sources, loaded, jobs);

  it("show each pull request once when two folders share a repo", () => {
    expect(rows.map((r) => r.pull.number)).toEqual([93, 94, 95]);
    expect(rows[0]?.job).toBe(jobs[0]);
  });

  it("filter, count, search, scope and sort", () => {
    const numbers = (f: PullFilter) => filterRows(rows, f).map((r) => r.pull.number);
    expect(numbers("factory")).toEqual([93]);
    expect(numbers("review")).toEqual([93]);
    expect(numbers("failing")).toEqual([95]);
    expect(numbers("drafts")).toEqual([94]);
    expect(filterCounts(rows)).toEqual({ all: 3, factory: 1, review: 1, failing: 1, drafts: 1 });
    expect(searchRows(rows, "#94").map((r) => r.pull.number)).toEqual([94]);
    expect(searchRows(rows, "eng-93").map((r) => r.pull.number)).toEqual([93]);
    expect(inScope(rows, { kind: "factory" }).length).toBe(1);
    expect(inScope(rows, { kind: "repo", repo: "Other/Repo" }).length).toBe(0);
    expect(sortRows(rows, "updated", false).map((r) => r.pull.number)).toEqual([94, 93, 95]);
    expect(sortRows(rows, "size", false)[0]?.pull.number).toBe(95);
    expect(sortRows(rows, "number", true)[0]?.pull.number).toBe(93);
  });

  it("give each project its open count, red when one fails", () => {
    expect(projectCounts(sources, loaded)).toEqual({ a: { open: 3, failing: true }, b: { open: 3, failing: true } });
  });

  it("say what went wrong in a way the page can act on", () => {
    expect(pullProblem("this project's origin isn't on GitHub, so it has no pull requests to list")).toBe("notGithub");
    expect(pullProblem("gh isn't installed or isn't on PATH")).toBe("noGh");
    expect(pullProblem("To get started with GitHub CLI, please run:  gh auth login")).toBe("signedOut");
    expect(pullProblem("error connecting to api.github.com")).toBe("offline");
  });
});
