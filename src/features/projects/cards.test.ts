import { describe, expect, it } from "vitest";
import type { Project, Reply } from "../../shared/types";
import { blankBot, shuffleLook } from "../bots/bots";
import { applyEvent, freshProject } from "./floor";
import { branchOf, busyBots, crewCount, crewSummary, hoverStatus, hoverWhen } from "./cards";

const RAGE = "#FF5A1F";
const reply = (patch: Partial<Reply> = {}): Reply => ({ kind: "reply", id: "r1", who: "4120", text: "", tools: [], crew: [], done: false, shift: 1, title: "t", ...patch });
const started = (patch: Partial<Project> = {}): Project => ({ ...freshProject(), fresh: false, ...patch });

describe("sidebar cards", () => {
  it("sums up the crew beside its dots", () => {
    expect(crewSummary({ all: 3, working: 2, failed: 1 })).toBe("2 working");
    expect(crewSummary({ all: 3, working: 0, failed: 1 })).toBe("1 failed");
    expect(crewSummary({ all: 3, working: 0, failed: 0 })).toBe("3 done");
  });

  it("names the branch a project works on", () => {
    expect(branchOf(started({ isRepo: true, currentBranch: "main" }))).toBe("main");
    expect(branchOf(started({ isRepo: true, branch: { mode: "new", branch: "", pull: false, worktree: false } }))).toBe("new branch");
    expect(branchOf(started({ isRepo: false }))).toBeUndefined();
  });

  it("heads the hover card with what the project is doing", () => {
    const none = crewCount([]);
    expect(hoverStatus(freshProject(), "idle", none, RAGE).text).toBe("Draft");
    expect(hoverStatus(started(), "working", none, RAGE)).toEqual({ text: "Foreman thinking", color: RAGE });
    expect(hoverStatus(started(), "working", { all: 1, working: 1, failed: 0 }, RAGE).text).toBe("1 helper working");
    expect(hoverStatus(started(), "needs", { all: 2, working: 0, failed: 2 }, RAGE).text).toBe("Needs you · 2 failed");
    expect(hoverStatus(started({ messages: [reply({ done: true })] }), "idle", none, RAGE).text).toBe("Done");
    expect(hoverStatus(started(), "idle", none, RAGE).text).toBe("Idle");
  });

  it("says how long an order ran or how long ago it ended", () => {
    expect(hoverWhen("working", reply({ startedAt: 0 }), 65_000)).toBe("running 1:05");
    expect(hoverWhen("idle", reply({ endedAt: 0 }), 30_000)).toBe("just now");
    expect(hoverWhen("idle", reply(), 30_000)).toBe("");
  });

  it("counts bots busy in their chat, as a PM, or on a crew", () => {
    const roster = ["Gary", "Pam", "Al"].map((name, i) => ({ ...blankBot(`b${i + 1}`), name }));
    const onCrew = applyEvent(reply(), { type: "hire", id: "h", task: "x", badge: "Al", look: shuffleLook() }, 0);
    const projects = [started({ bot: "b1", messages: [reply()] }), started({ messages: [onCrew] })];
    expect([...busyBots(projects, roster)].sort()).toEqual(["b1", "b3"]);
  });
});
