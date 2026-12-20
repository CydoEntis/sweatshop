import { describe, expect, it } from "vitest";
import type { JobView, Pull, PullPage, RepoView } from "../../shared/api";
import type { FloorJob } from "../factory/line";
import { checkState, filterPulls, jobFor } from "./pulls";

const pull = (number: number, more: Partial<Pull> = {}): Pull => ({
  number,
  title: `PR ${number}`,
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

const [p93, p94, p95] = [pull(93), pull(94, { draft: true }), pull(95, { checks: { passed: 2, failed: 1, running: 1 }, review: "approved" })];
const page: PullPage = { repo: "Cydo/Roads", more: false, pulls: [p93, p94, p95] };
const job = (pr: number, web: string | null): FloorJob => ({ view: { job: { pr } } as unknown as JobView, repo: { web } as RepoView });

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

  it("filter by what needs doing", () => {
    const jobs = [job(93, "https://github.com/cydo/roads")];
    const numbers = (f: Parameters<typeof filterPulls>[2]) => filterPulls(page, jobs, f).map((p) => p.number);
    expect(numbers("all")).toEqual([93, 94, 95]);
    expect(numbers("factory")).toEqual([93]);
    expect(numbers("review")).toEqual([93]);
    expect(numbers("failing")).toEqual([95]);
    expect(numbers("drafts")).toEqual([94]);
  });
});
