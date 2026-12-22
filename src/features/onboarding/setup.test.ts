import { describe, expect, it } from "vitest";
import { advance, back, continueLabel, FINISHED, isDone, jump, onboardedFrom, progressPatch, RERUN, resume, STEPS, summary } from "./setup";

describe("first-run progress", () => {
  it("starts at the first step, and resumes a saved one", () => {
    expect(resume(undefined)).toEqual({ step: 0, furthest: 0 });
    expect(resume(3)).toEqual({ step: 3, furthest: 3 });
  });

  it("starts over on a junk or out-of-range save", () => {
    expect(resume("x").step).toBe(0);
    expect(resume(1.5).step).toBe(0);
    expect(resume(99).step).toBe(STEPS.length - 1);
    expect(resume(-4).step).toBe(0);
  });

  it("moves on and back, keeping the furthest step", () => {
    let p = resume(0);
    p = advance(advance(advance(p)));
    expect(p).toEqual({ step: 3, furthest: 3 });
    p = back(p);
    expect(p).toEqual({ step: 2, furthest: 3 });
    expect(advance(p)).toEqual({ step: 3, furthest: 3 });
  });

  it("stops at both ends", () => {
    expect(back(resume(0)).step).toBe(0);
    expect(advance(resume(STEPS.length - 1)).step).toBe(STEPS.length - 1);
  });

  it("jumps only to a step already reached", () => {
    const p = { step: 3, furthest: 3 };
    expect(jump(p, 1).step).toBe(1);
    expect(jump({ step: 1, furthest: 3 }, 3).step).toBe(3);
    expect(jump(p, 5)).toBe(p);
  });

  it("marks the steps behind the furthest as done, but not the one open", () => {
    const p = { step: 1, furthest: 3 };
    expect([0, 1, 2, 3, 4].map((i) => isDone(p, i))).toEqual([true, false, true, false, false]);
  });

  it("saves the furthest step to resume at", () => {
    expect(progressPatch({ step: 1, furthest: 4 })).toEqual({ setupStep: 4 });
  });
});

describe("finishing, skipping and running it again", () => {
  it("finishing and skipping mark it done and clear the resume point", () => {
    expect(FINISHED).toEqual({ onboarded: true, setupStep: 0 });
  });

  it("running it again from Settings opens it from the first step", () => {
    expect(RERUN).toEqual({ onboarded: false, setupStep: 0 });
  });
});

describe("saves from before the flag", () => {
  it("keeps a saved answer", () => {
    expect(onboardedFrom({ onboarded: false, theme: "soot" })).toBe(false);
    expect(onboardedFrom({ onboarded: true })).toBe(true);
  });

  it("doesn't send someone who already has settings back through first-run", () => {
    expect(onboardedFrom({ theme: "paper", sound: true })).toBe(true);
  });

  it("a first launch, with nothing saved, sees it", () => {
    expect(onboardedFrom({})).toBe(false);
  });
});

describe("the Continue button", () => {
  const none = { ready: false, machines: 0 };

  it("says what carrying on without choosing means", () => {
    expect(continueLabel("welcome", none)).toBe("Get started");
    expect(continueLabel("agents", none)).toBe("Skip for now");
    expect(continueLabel("agents", { ...none, ready: true })).toBe("Continue");
    expect(continueLabel("machines", none)).toBe("Just this computer");
    expect(continueLabel("machines", { ...none, machines: 1 })).toBe("Continue");
    expect(continueLabel("projects", none)).toBe("Skip for now");
    expect(continueLabel("projects", { ...none, folder: "/a/b" })).toBe("Continue");
  });
});

describe("the recap", () => {
  const base = { machines: [{ id: "m", name: "box", host: "box" }], effects: "high", sound: false, permissionMode: "acceptEdits" } as const;

  it("has a row per choice, each pointing at its step", () => {
    const rows = summary({ ...base, machines: [...base.machines] }, { ready: true, machines: 1, folder: "/home/me/code/api" }, "Claude Code");
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["Foreman", "Claude Code"],
      ["Machines", "This computer + 1 over SSH"],
      ["Effects", "High · sound off"],
      ["Project", "api"],
      ["Permissions", "Edit files"],
    ]);
    expect(rows.map((r) => r.step)).toEqual(["agents", "machines", "effects", "projects", "projects"]);
  });

  it("says plainly when nothing was chosen", () => {
    const rows = summary({ ...base, machines: [] }, { ready: false, machines: 0 }, "Claude Code");
    expect(rows[0]!.value).toBe("None signed in yet");
    expect(rows[1]!.value).toBe("This computer");
    expect(rows[3]!.value).toBe("None yet");
  });
});
