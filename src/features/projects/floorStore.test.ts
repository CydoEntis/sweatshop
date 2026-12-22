import { describe, expect, it } from "vitest";
import { floorReducer, freshProject, type FloorAction, type FloorState } from "./floor";
import { createFloorStore, type Later } from "./floorStore";
import { NO_MODS, type Order, type Reply, type WorkEvent } from "../../shared/types";

const order: Order = { kind: "order", id: "o1", words: "fix", sent: "fix", added: [], level: 0, points: 0, mult: 1, mods: NO_MODS, model: "Default", images: [] };
const reply: Reply = { kind: "reply", id: "r1", who: "", text: "", tools: [], crew: [], done: false, shift: 1, title: "t" };

function started(): { state: FloorState; id: string } {
  const added = floorReducer({ projects: [] }, { type: "add", project: { ...freshProject(), fresh: false } });
  const id = added.selectedId ?? "";
  return { state: floorReducer(added, { type: "order", projectId: id, order, reply }), id };
}

/** A frame that runs only when the test says so. */
function frames() {
  let waiting: (() => void) | undefined;
  const later: Later = (run) => {
    waiting = run;
    return () => (waiting = undefined);
  };
  return { later, pending: () => waiting !== undefined, frame: () => { const run = waiting; waiting = undefined; run?.(); } };
}

const event = (id: string, e: WorkEvent, n: number): FloorAction => ({ type: "event", projectId: id, replyId: "r1", event: e, now: n });

describe("the floor store", () => {
  it("shows streamed words once a frame, but keeps the floor current as each lands", () => {
    const { state, id } = started();
    const ref = { current: state };
    const shown: FloorState[] = [];
    const f = frames();
    const store = createFloorStore(ref, (s) => shown.push(s), f.later);
    store.dispatch(event(id, { type: "text", text: "a" }, 1));
    store.dispatch(event(id, { type: "text", text: "b" }, 2));
    store.dispatch(event(id, { type: "text", text: "c" }, 3));
    expect(shown).toHaveLength(0);
    expect(ref.current.projects[0]?.messages.at(-1)).toMatchObject({ text: "abc" });
    f.frame();
    expect(shown).toHaveLength(1);
    expect(shown[0]).toBe(ref.current);
  });

  it("shows anything but words at once, with the words before it", () => {
    const { state, id } = started();
    const ref = { current: state };
    const shown: FloorState[] = [];
    const f = frames();
    const store = createFloorStore(ref, (s) => shown.push(s), f.later);
    store.dispatch(event(id, { type: "text", text: "hello" }, 1));
    store.dispatch(event(id, { type: "tool", name: "Read", detail: "a.ts" }, 2));
    expect(shown).toHaveLength(1);
    expect(f.pending()).toBe(false);
    expect(shown[0]?.projects[0]?.messages.at(-1)).toMatchObject({ text: "hello", tools: [{ name: "Read" }] });
    store.dispatch(event(id, { type: "text", text: "bye" }, 3));
    store.dispatch(event(id, { type: "done" }, 4));
    expect(shown).toHaveLength(2);
    expect(shown[1]?.projects[0]?.messages.at(-1)).toMatchObject({ text: "hellobye", done: true });
  });

  it("ends on the same floor as running every action straight through, whatever the frames do", () => {
    const { state, id } = started();
    const events: WorkEvent[] = [{ type: "session", id: "s" }];
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 2000; i++) {
      const r = rnd();
      if (r < 0.7) events.push({ type: "text", text: `w${i} ` });
      else if (r < 0.8) events.push({ type: "tool", name: "Edit", detail: `f${i}.ts` });
      else if (r < 0.85) events.push({ type: "hire", id: `h${i}`, task: "t", badge: `B${i}` });
      else if (r < 0.95) events.push({ type: "usage", tokens: 5, costUsd: 0.01 });
      else events.push({ type: "paragraph" });
    }
    events.push({ type: "done" });
    const actions = events.map((e, i) => event(id, e, i + 1));
    const expected = actions.reduce(floorReducer, state);

    const ref = { current: state };
    const f = frames();
    let last: FloorState = state;
    const store = createFloorStore(ref, (s) => (last = s), f.later);
    actions.forEach((a) => {
      store.dispatch(a);
      if (rnd() < 0.2) f.frame();
    });
    f.frame();
    expect(ref.current).toEqual(expected);
    expect(last).toEqual(expected);
  });
});
