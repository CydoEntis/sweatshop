import { describe, expect, it } from "vitest";
import type { FactoryJob, JobView, RepoView } from "../../shared/api";
import { approveTo, cardState, changes, chipName, fileGroups, onLine, ticketLabel, nextMult, prLink, sendBackTo, shipBonuses, shippedSince, tally, waitReason, type FloorJob } from "./line";

function view(job: Partial<FactoryJob>, more: Partial<JobView> = {}): JobView {
  return {
    dir: `/r/.factory/jobs/${job.id ?? "001"}`,
    job: {
      id: "001",
      slug: "x",
      title: "Fix it",
      ticket: { source: "github", key: "#12", url: null },
      stage: "intake",
      risk: "low",
      flags: [],
      pr: null,
      branch: null,
      rounds: [],
      tokens: 0,
      elapsed_s: 0,
      needs_human: null,
      outcome: null,
      files: ["issue.md"],
      ...job,
    },
    broken: null,
    notes: { stalled: null, runs: [], finished: null, roundsSeen: 0 },
    reviewers: [],
    choices: [],
    needsTicket: false,
    ...more,
  };
}

const repo: RepoView = { settings: { path: "/r", provider: "claude", model: null, effort: null, allow: [] }, name: "r", config: null, web: "https://github.com/a/r", problem: null, jobs: [] };
const on = (v: JobView): FloorJob => ({ view: v, repo });

describe("card states", () => {
  it("reads a ticket that has no text yet", () => {
    expect(cardState(view({ files: [] }), true, undefined)).toEqual({ kind: "reading" });
    expect(cardState(view({ files: [] }), false, "Paused")).toEqual({ kind: "queued", why: "Paused" });
  });

  it("asks for a ticket it couldn't read", () => {
    const v = view({ stage: "needs-human", files: [], needs_human: { from: "intake", reason: "escalated", note: "Couldn't read ENG-4" } }, { needsTicket: true });
    expect(cardState(v, false, undefined)).toEqual({ kind: "unread", why: "Couldn't read ENG-4" });
  });

  it("names what a working station does", () => {
    expect(cardState(view({ stage: "spec" }), true, undefined)).toMatchObject({ kind: "working", doing: "Writing the plan" });
    const checking = view({ stage: "build", rounds: [{}], files: ["issue.md", "round-1/build.md"] });
    expect(cardState(checking, true, undefined)).toMatchObject({ kind: "working", doing: "Running checks" });
  });

  it("shows a job sent back by a failed inspection", () => {
    const v = view({ stage: "build", rounds: [{ gate: "pass", code: "fail" }, {}] });
    expect(cardState(v, false, undefined)).toEqual({ kind: "sentBack", round: 2 });
  });

  it("stalls, ships and closes", () => {
    expect(cardState(view({ stage: "build" }, { notes: { stalled: "exit 137", runs: [], finished: null, roundsSeen: 0 } }), false, undefined)).toEqual({ kind: "stalled", why: "exit 137" });
    expect(cardState(view({ stage: "done", outcome: "ready" }), false, undefined)).toEqual({ kind: "shipped" });
    expect(cardState(view({ stage: "done", outcome: "rejected" }), false, undefined)).toEqual({ kind: "closed", why: "Rejected at intake" });
  });
});

describe("waiting on you", () => {
  it("says why, counting only rounds since the last send-back", () => {
    const risky = view({ stage: "needs-human", risk: "high", needs_human: { from: "spec", reason: "spec-approval", note: null } });
    expect(waitReason(risky)).toBe("Risky plan");
    const failed = view({ stage: "needs-human", rounds: [{}, {}, {}, {}], needs_human: { from: "review", reason: "round-cap", note: null } }, { notes: { stalled: null, runs: [], finished: null, roundsSeen: 1 } });
    expect(waitReason(failed)).toBe("Failed inspection 3 times");
  });

  it("approves a plan into building and sends it back to the plan", () => {
    const v = view(
      { stage: "needs-human", needs_human: { from: "spec", reason: "spec-approval", note: null } },
      { choices: [{ to: "build", label: "Approve the plan" }, { to: "spec", label: "Send the plan back" }, { to: "done", label: "Close the job" }] },
    );
    expect(approveTo(v)).toBe("build");
    expect(sendBackTo(v)).toBe("spec");
    const capped = view({ stage: "needs-human", needs_human: { from: "review", reason: "round-cap", note: null } }, { choices: [{ to: "build", label: "Send it back" }, { to: "done", label: "Close" }] });
    expect(approveTo(capped)).toBe("build");
    expect(sendBackTo(capped)).toBe("build");
  });
});

describe("the floor", () => {
  it("tallies today's ships, running, waiting and stalled", () => {
    const now = new Date(2026, 11, 20, 15).getTime();
    const jobs = [
      on(view({ id: "1", stage: "done", outcome: "ready" }, { dir: "/a", notes: { stalled: null, runs: [], finished: now / 1000 - 60, roundsSeen: 0 } })),
      on(view({ id: "2", stage: "done", outcome: "ready" }, { dir: "/b", notes: { stalled: null, runs: [], finished: now / 1000 - 86400, roundsSeen: 0 } })),
      on(view({ id: "3", stage: "build" }, { dir: "/c" })),
      on(view({ id: "4", stage: "needs-human" }, { dir: "/d" })),
    ];
    expect(tally(jobs, ["/c"], now)).toEqual({ shippedToday: 1, running: 1, waiting: 1, stalled: 0 });
  });

  it("notices ships, waits and a cleared line", () => {
    const before = [on(view({ stage: "approve" })), on(view({ id: "2", stage: "spec" }, { dir: "/two" }))];
    const after = [on(view({ stage: "done", outcome: "ready" })), on(view({ id: "2", stage: "needs-human" }, { dir: "/two" }))];
    const c = changes(before, after);
    expect(c.shipped.map((j) => j.view.dir)).toEqual(["/r/.factory/jobs/001"]);
    expect(c.waiting.map((j) => j.view.dir)).toEqual(["/two"]);
    expect(c.lineCleared).toBe(false);
    expect(changes(after.slice(0, 1).concat(before.slice(1)), after.slice(0, 1)).lineCleared).toBe(true);
  });

  it("finds ships that landed while the window was closed", () => {
    const shipped = on(view({ stage: "done", outcome: "ready" }, { notes: { stalled: null, runs: [], finished: 2000, roundsSeen: 0 } }));
    expect(shippedSince([shipped], 1_000_000)).toHaveLength(1);
    expect(shippedSince([shipped], 3_000_000)).toHaveLength(0);
  });

  it("pays more for a clean inspection, and more again for ships in a row", () => {
    expect(shipBonuses(view({ rounds: [{ code: "pass" }] })).map((b) => b.points)).toEqual([1200, 400]);
    expect(shipBonuses(view({ rounds: [{}, {}] })).map((b) => b.points)).toEqual([1200]);
    expect(nextMult(1, 0, 10_000)).toBe(1.5);
    expect(nextMult(3, 0, 10_000)).toBe(3);
    expect(nextMult(2, 0, 5 * 60 * 1000)).toBe(1);
  });

  it("names chips and links pull requests", () => {
    expect([chipName("code"), chipName("ui"), chipName("security"), chipName("gate"), chipName("perf")]).toEqual(["Code", "UI", "SEC", "Checks", "Perf"]);
    expect(prLink(repo, 93)).toBe("https://github.com/a/r/pull/93");
    expect(prLink({ ...repo, web: null }, 93)).toBeUndefined();
  });
});

describe("job files", () => {
  it("group by station, rounds in order", () => {
    const groups = fileGroups(["issue.md", "intake.md", "spec.md", "spec.superseded.md", "round-2/build.md", "round-1/build.md", "round-1/checks.md", "round-1/review-code.md", "feedback.md", "decision.md"]);
    expect(groups.map((g) => g.name)).toEqual(["Ticket", "01 Intake", "02 Blueprint", "03 Assembly", "04 Inspection", "Your notes", "05 Sign-off"]);
    expect(groups[3]?.files).toEqual(["round-1/build.md", "round-1/checks.md", "round-2/build.md"]);
  });
});

describe("tickets", () => {
  it("read as their tracker writes them", () => {
    expect(ticketLabel("github", "93")).toBe("#93");
    expect(ticketLabel("linear", "ENG-4")).toBe("ENG-4");
  });

  it("are found on the line by source and key", () => {
    const job = on(view({ ticket: { source: "github", key: "93", url: null } }));
    expect(onLine([job], "/r", "github", "93")).toBe(job);
    expect(onLine([job], "/r", "github", "94")).toBeUndefined();
    expect(onLine([job], "/other", "github", "93")).toBeUndefined();
  });
});
