import { describe, expect, it } from "vitest";
import type { Helper, Reply } from "../../shared/types";
import { canStopHelper, crewSummary, dockPace, floorChatter, needsLook, shiftStatus, statusClass, statusWord, stopLine, troubleLine } from "./crew";

const helper = (over: Partial<Helper>): Helper => ({ id: "a", badge: "Kevin", boss: "Sal", task: "Write tests", status: "working", log: [], tools: 0, tokens: 0, prevTokens: 0, prevAt: 0, tokensAt: 0, startedAt: 1000, ...over });
const shift = (crew: Helper[], done = false): Reply => ({ kind: "reply", id: "r", who: "Sal", text: "", tools: [], crew, done, shift: 1, title: "t" });

describe("the crew", () => {
  it("sums a crew up in one line", () => {
    expect(crewSummary([helper({}), helper({ status: "done" }), helper({ status: "promoted" }), helper({ status: "home" })])).toBe("1 working · 2 done · 1 sent home");
    expect(crewSummary([])).toBe("");
  });

  it("says what the shift is up to", () => {
    expect(shiftStatus(undefined)).toBe("Waiting for your order");
    expect(shiftStatus(shift([helper({})]))).toBe("Delegating · 1 out on tasks");
    expect(shiftStatus(shift([]))).toBe("Thinking");
    expect(shiftStatus(shift([helper({ status: "done", outcome: "done" }), helper({ status: "failed" })], true))).toBe("Collecting reports · 1 of 2 in");
  });

  it("tells the floor's chatter newest first", () => {
    const crew = [helper({ status: "done", outcome: "done", endedAt: 5000, result: "All green.\nDetails" }), helper({ id: "b", badge: "Gary", startedAt: 2000, status: "home", outcome: "home", endedAt: 3000 })];
    expect(floorChatter(shift(crew)).map((c) => [c.who, c.text])).toEqual([
      ["Kevin → Foreman", "All green."],
      ["Gary", "went home"],
      ["Foreman → Gary", "Write tests"],
      ["Foreman → Kevin", "Write tests"],
    ]);
  });
});

describe("the dock header pace", () => {
  it("shows the token rate when an employee has reported one", () => {
    const busy = helper({ tokens: 3000, prevTokens: 1000, prevAt: 1000, tokensAt: 2000 });
    expect(dockPace([busy], 3000)).toBe("2.0k tok/s");
  });

  it("says working, not idle, while employees run without a fresh rate", () => {
    expect(dockPace([helper({}), helper({ id: "b", status: "done" })], 50_000)).toBe("working");
  });

  it("says idle only when nothing is working", () => {
    expect(dockPace([helper({ status: "done" }), helper({ id: "b", status: "home" })], 50_000)).toBe("idle");
    expect(dockPace([], 0)).toBe("idle");
  });
});

describe("an employee that ended badly", () => {
  it("says what the agent reported and never claims the boss said shut up", () => {
    const h = helper({ badge: "Hector", task: "Build AI caller", status: "stopped", outcome: "stopped", reason: "killed" });
    expect(troubleLine(h)).toBe('Hector stopped before finishing: killed. Its job "Build AI caller" is unfinished.');
    expect(stopLine(h)).not.toMatch(/shut up/i);
    expect(needsLook(h)).toBe(true);
  });

  it("says a cut-off employee was unfinished when the run ended", () => {
    const h = helper({ status: "stopped", outcome: "stopped", cutOff: true, reason: "the foreman's run ended while it was still working" });
    expect(stopLine(h)).toMatch(/^Cut off, unfinished/);
  });

  it("lets the boss fire an employee only while it works and isn't already going", () => {
    expect(canStopHelper(helper({}))).toBe(true);
    expect(canStopHelper(helper({ firing: true }))).toBe(false);
    expect(canStopHelper(helper({ status: "done" }))).toBe(false);
    expect(canStopHelper(helper({ look: {} as unknown as Helper["look"] }))).toBe(false);
  });

  it("calls a fired employee fired, not sent home, and sums them apart", () => {
    const fired = helper({ status: "home", outcome: "home", fired: true });
    expect(statusWord(fired)).toBe("fired");
    expect(statusClass(fired)).toBe("fired");
    expect(statusWord(helper({ status: "home", outcome: "home" }))).toBe("sent home");
    expect(crewSummary([fired, helper({ id: "b", status: "home", outcome: "home" })])).toBe("1 sent home · 1 fired");
  });

  it("stops needing a look once cleared", () => {
    expect(needsLook(helper({ status: "slipped", outcome: "stopped" }))).toBe(false);
  });
});
