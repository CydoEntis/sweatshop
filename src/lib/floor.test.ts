import { describe, expect, it } from "vitest";
import {
  applyEvent,
  crewWorking,
  floorReducer,
  isWorking,
  latestCrew,
  newForeman,
  newProject,
  restore,
  showsSos,
  SOS_AFTER,
  type FloorState,
  type Target,
} from "./floor";
import type { BossMessage, ForemanMessage, WorkEvent } from "./types";

const boss = (level: BossMessage["level"] = 0): BossMessage => ({ kind: "boss", id: `b${Math.random()}`, original: "x", sent: "x", level });

function withOrder(): { state: FloorState; target: Target } {
  const project = newProject("/code/app", "claude");
  let state = floorReducer({ projects: [] }, { type: "open", project });
  state = floorReducer(state, { type: "assign", projectId: project.id, boss: boss(), replyId: "r1" });
  return { state, target: { projectId: project.id, replyId: "r1" } };
}

const send = (state: FloorState, target: Target, ...events: WorkEvent[]) =>
  events.reduce((s, event) => floorReducer(s, { type: "event", target, event }), state);

const reply = (state: FloorState) => state.projects[0]!.messages.find((m): m is ForemanMessage => m.kind === "foreman")!;

describe("the foreman's crew", () => {
  it("hires, works and finishes", () => {
    const { state, target } = withOrder();
    const next = send(
      state,
      target,
      { type: "hire", id: "a", task: "Read the tests" },
      { type: "crewAction", id: "a", detail: "Read · a.test.ts" },
      { type: "crewDone", id: "a", outcome: "done", summary: "All green" },
    );
    const [employee] = reply(next).crew;
    expect(employee).toMatchObject({ task: "Read the tests", status: "done", actions: ["Read · a.test.ts"], summary: "All green" });
  });

  it("hires each helper once", () => {
    const { state, target } = withOrder();
    const next = send(state, target, { type: "hire", id: "a", task: "t" }, { type: "hire", id: "a", task: "t" });
    expect(reply(next).crew).toHaveLength(1);
  });

  it("sends anyone still working home when the foreman stops", () => {
    const { state, target } = withOrder();
    const next = send(state, target, { type: "hire", id: "a", task: "t" }, { type: "cancelled" });
    expect(reply(next).crew[0]?.status).toBe("stopped");
    expect(reply(next).interrupted).toBe(true);
  });

  it("counts who is still working", () => {
    const { state, target } = withOrder();
    const next = send(state, target, { type: "hire", id: "a", task: "t" }, { type: "hire", id: "b", task: "t" }, {
      type: "crewDone",
      id: "a",
      outcome: "done",
      summary: null,
    });
    expect(crewWorking(next.projects[0]!)).toBe(1);
    expect(latestCrew(next.projects[0]!)?.id).toBe("r1");
  });

  it("dismisses only finished employees", () => {
    const { state, target } = withOrder();
    let next = send(state, target, { type: "hire", id: "a", task: "t" });
    next = floorReducer(next, { type: "dismiss", target, employeeId: "a" });
    expect(reply(next).crew[0]?.dismissed).toBeUndefined();
    next = send(next, target, { type: "crewDone", id: "a", outcome: "done", summary: null });
    next = floorReducer(next, { type: "dismiss", target, employeeId: "a" });
    expect(reply(next).crew[0]?.dismissed).toBe(true);
  });

  it("keeps one employee of the month per crew", () => {
    const { state, target } = withOrder();
    let next = send(state, target, { type: "hire", id: "a", task: "t" }, { type: "hire", id: "b", task: "t" });
    next = floorReducer(next, { type: "promote", target, employeeId: "a" });
    next = floorReducer(next, { type: "promote", target, employeeId: "b" });
    expect(reply(next).crew.map((e) => e.promoted)).toEqual([false, true]);
  });
});

describe("the foreman", () => {
  it("keeps its session and the tokens it burns", () => {
    const { state, target } = withOrder();
    const next = send(state, target, { type: "session", id: "s1" }, { type: "usage", tokens: 10, costUsd: 0.5 }, { type: "done" });
    const project = next.projects[0]!;
    expect(project.foreman?.sessionId).toBe("s1");
    expect(project.tokens).toBe(10);
    expect(project.costUsd).toBe(0.5);
    expect(isWorking(project)).toBe(false);
  });

  it("starts tapping SOS after enough shouting", () => {
    const { state } = withOrder();
    const id = state.projects[0]!.id;
    let next = state;
    for (let i = 0; i < SOS_AFTER; i++) {
      next = floorReducer(next, { type: "assign", projectId: id, boss: boss(2), replyId: `r${i + 2}` });
    }
    expect(showsSos(next.projects[0]!)).toBe(true);
  });

  it("fires and replaces, with the old foreman's session left behind", () => {
    const { state, target } = withOrder();
    const id = target.projectId;
    let next = send(state, target, { type: "session", id: "s1" }, { type: "done" });
    const old = next.projects[0]!.foreman!.badge;
    next = floorReducer(next, { type: "fire", projectId: id, replacement: newForeman("notes") });
    const project = next.projects[0]!;
    expect(project.fired).toEqual([old]);
    expect(project.foreman?.sessionId).toBeUndefined();
    expect(project.foreman?.handoverPending).toBe(true);
  });

  it("ignores a late session from a fired foreman", () => {
    const { state, target } = withOrder();
    let next = floorReducer(state, { type: "fire", projectId: target.projectId, replacement: newForeman() });
    next = send(next, target, { type: "session", id: "old" });
    expect(next.projects[0]!.foreman?.sessionId).toBeUndefined();
  });

  it("leaves the floor without a foreman after just firing", () => {
    const { state, target } = withOrder();
    const next = floorReducer(state, { type: "fire", projectId: target.projectId });
    expect(next.projects[0]!.foreman).toBeUndefined();
    const hired = floorReducer(next, { type: "hireForeman", projectId: target.projectId, foreman: newForeman() });
    expect(hired.projects[0]!.foreman).toBeDefined();
  });
});

describe("restore", () => {
  it("cuts off replies that were running when the app closed", () => {
    const { state, target } = withOrder();
    const next = restore(send(state, target, { type: "hire", id: "a", task: "t" }));
    expect(reply(next)).toMatchObject({ done: true, interrupted: true });
    expect(reply(next).crew[0]?.status).toBe("stopped");
  });
});

describe("applyEvent", () => {
  it("breaks paragraphs only after text", () => {
    const empty: ForemanMessage = { kind: "foreman", id: "r", foremanBadge: "1", text: "", tools: [], crew: [], done: false };
    expect(applyEvent(empty, { type: "paragraph" }).text).toBe("");
    expect(applyEvent({ ...empty, text: "a" }, { type: "paragraph" }).text).toBe("a\n\n");
  });
});
