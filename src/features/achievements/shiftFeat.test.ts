import { describe, expect, it } from "vitest";
import { applyEvent, freshProject } from "../projects/floor";
import { NO_MODS, type Order, type Project, type Reply, type WorkEvent } from "../../shared/types";
import { shiftFeat } from "./shiftFeat";

const order: Order = { kind: "order", id: "o1", words: "FIX", sent: "FIX", added: [], level: 2, points: 0, mult: 1, mods: NO_MODS, model: "Default", images: [] };
const blank: Reply = { kind: "reply", id: "r1", who: "4120", text: "", tools: [], crew: [], done: false, shift: 1, title: "t" };
const run = (events: WorkEvent[], start: Reply = blank) => events.reduce((r, e, i) => applyEvent(r, e, i), start);
const withReply = (reply: Reply): Project => ({ ...freshProject(), messages: [order, reply] });

describe("shiftFeat", () => {
  it("counts the crew and the failures at the order's level", () => {
    const reply = run([{ type: "hire", id: "a", task: "x" }, { type: "hire", id: "b", task: "y" }, { type: "crewDone", id: "b", outcome: "failed", summary: null }]);
    expect(shiftFeat(withReply(reply), "r1")).toEqual({ type: "shiftDone", helpers: 2, failed: 1, level: 2 });
  });

  it("ignores a shift with no crew, a handover note and an unknown reply", () => {
    expect(shiftFeat(withReply(blank), "r1")).toBeUndefined();
    const handover = run([{ type: "hire", id: "a", task: "x" }], { ...blank, handover: true });
    expect(shiftFeat(withReply(handover), "r1")).toBeUndefined();
    expect(shiftFeat(withReply(blank), "nope")).toBeUndefined();
    expect(shiftFeat(undefined, "r1")).toBeUndefined();
  });
});
