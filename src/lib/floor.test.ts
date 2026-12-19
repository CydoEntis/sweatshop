import { describe, expect, it } from "vitest";
import {
  chatHistory,
  floorReducer,
  isWorking,
  newWorker,
  pickDefaultModel,
  restore,
  runningJobs,
  showsSos,
  SOS_AFTER,
  type FloorState,
} from "./floor";
import type { BossMessage } from "./types";

const boss = (sent: string, level: 0 | 1 | 2 | 3 = 0): BossMessage => ({
  kind: "boss",
  id: `b-${sent}`,
  original: sent,
  sent,
  level,
});

function hired(provider: "claude" | "chatgpt" = "chatgpt"): [FloorState, string] {
  const worker = newWorker(provider, { folder: "/tmp" });
  return [floorReducer({ workers: [] }, { type: "hire", worker }), worker.id];
}

describe("floorReducer", () => {
  it("streams text into the reply and finishes it", () => {
    let [state, id] = hired();
    state = floorReducer(state, { type: "assign", workerId: id, boss: boss("hi"), replyId: "r1" });
    expect(isWorking(state.workers[0]!)).toBe(true);
    const target = { workerId: id, replyId: "r1" };
    state = floorReducer(state, { type: "event", target, event: { type: "text", text: "Hel" } });
    state = floorReducer(state, { type: "event", target, event: { type: "text", text: "lo" } });
    state = floorReducer(state, { type: "event", target, event: { type: "usage", tokens: 12, costUsd: 0.25 } });
    state = floorReducer(state, { type: "event", target, event: { type: "done" } });
    const worker = state.workers[0]!;
    expect(worker.messages.at(-1)).toMatchObject({ kind: "worker", text: "Hello", done: true });
    expect(worker.tokens).toBe(12);
    expect(worker.costUsd).toBe(0.25);
    expect(isWorking(worker)).toBe(false);
  });

  it("breaks paragraphs between assistant messages only after text", () => {
    let [state, id] = hired("claude");
    state = floorReducer(state, { type: "assign", workerId: id, boss: boss("go"), replyId: "r1" });
    const target = { workerId: id, replyId: "r1" };
    state = floorReducer(state, { type: "event", target, event: { type: "paragraph" } });
    state = floorReducer(state, { type: "event", target, event: { type: "text", text: "a" } });
    state = floorReducer(state, { type: "event", target, event: { type: "paragraph" } });
    state = floorReducer(state, { type: "event", target, event: { type: "text", text: "b" } });
    expect(state.workers[0]!.messages.at(-1)).toMatchObject({ text: "a\n\nb" });
  });

  it("runs a swarm as one job per card", () => {
    let [state, id] = hired();
    state = floorReducer(state, { type: "assign", workerId: id, boss: boss("go"), replyId: "s1", cards: 3 });
    expect(runningJobs(state.workers[0]!)).toEqual(["s1:0", "s1:1", "s1:2"]);
    state = floorReducer(state, {
      type: "event",
      target: { workerId: id, replyId: "s1", cardId: "1" },
      event: { type: "cancelled" },
    });
    expect(runningJobs(state.workers[0]!)).toEqual(["s1:0", "s1:2"]);
  });

  it("counts shouted prompts towards the SOS", () => {
    let [state, id] = hired();
    for (let i = 0; i < SOS_AFTER; i++) {
      state = floorReducer(state, { type: "assign", workerId: id, boss: boss(`m${i}`, 3), replyId: `r${i}` });
    }
    expect(showsSos(state.workers[0]!)).toBe(true);
  });

  it("keeps one employee of the month", () => {
    let [state, a] = hired();
    const b = newWorker("chatgpt");
    state = floorReducer(state, { type: "hire", worker: b });
    state = floorReducer(state, { type: "toggleEmployeeOfTheMonth", workerId: a });
    state = floorReducer(state, { type: "toggleEmployeeOfTheMonth", workerId: b.id });
    expect(state.workers.map((w) => w.employeeOfTheMonth)).toEqual([false, true]);
  });
});

describe("chatHistory", () => {
  it("sends the promoted swarm answer and the handover", () => {
    let state: FloorState = { workers: [] };
    const worker = newWorker("chatgpt", { handover: "- the build is red" });
    state = floorReducer(state, { type: "hire", worker });
    state = floorReducer(state, { type: "assign", workerId: worker.id, boss: boss("go"), replyId: "s1", cards: 2 });
    for (const cardId of ["0", "1"]) {
      state = floorReducer(state, {
        type: "event",
        target: { workerId: worker.id, replyId: "s1", cardId },
        event: { type: "text", text: `answer ${cardId}` },
      });
    }
    state = floorReducer(state, { type: "promote", workerId: worker.id, replyId: "s1", cardId: "1" });
    expect(chatHistory(state.workers[0]!)).toEqual([
      { role: "system", content: expect.stringContaining("the build is red") },
      { role: "user", content: "go" },
      { role: "assistant", content: "answer 1" },
    ]);
  });
});

describe("restore", () => {
  it("marks replies cut off by a restart", () => {
    let [state, id] = hired();
    state = floorReducer(state, { type: "assign", workerId: id, boss: boss("hi"), replyId: "r1" });
    expect(restore(state).workers[0]!.messages.at(-1)).toMatchObject({ done: true, interrupted: true });
  });
});

describe("pickDefaultModel", () => {
  it("prefers the newest plain gpt model", () => {
    expect(pickDefaultModel(["o4-mini", "gpt-5.2", "gpt-5", "gpt-5.2-mini", "gpt-4.1"])).toBe("gpt-5.2");
    expect(pickDefaultModel(["o4-mini"])).toBe("o4-mini");
    expect(pickDefaultModel([])).toBeUndefined();
  });
});
