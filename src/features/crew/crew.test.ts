import { describe, expect, it } from "vitest";
import type { Helper, Reply } from "../../shared/types";
import { crewSummary, dockPace, floorChatter, shiftStatus } from "./crew";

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
  it("shows the token rate when a helper has reported one", () => {
    const busy = helper({ tokens: 3000, prevTokens: 1000, prevAt: 1000, tokensAt: 2000 });
    expect(dockPace([busy], 3000)).toBe("2.0k tok/s");
  });

  it("says working, not idle, while helpers run without a fresh rate", () => {
    expect(dockPace([helper({}), helper({ id: "b", status: "done" })], 50_000)).toBe("working");
  });

  it("says idle only when nothing is working", () => {
    expect(dockPace([helper({ status: "done" }), helper({ id: "b", status: "home" })], 50_000)).toBe("idle");
    expect(dockPace([], 0)).toBe("idle");
  });
});
