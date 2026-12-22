import { describe, expect, it } from "vitest";
import { canSlip, currentShift, grade, projectTokens, wasted } from "../crew/crew";
import { applyEvent, firstWords, floorReducer, freshProject, isBlankDraft, isBusy, lastOrder, projectLabel, recapOf, RECAP_CHARS, restore, sessionTitle, sideBucket, type FloorState } from "./floor";
import { NO_MODS, type Order, type Project, type Reply, type WorkEvent } from "../../shared/types";

const reply = (): Reply => ({ kind: "reply", id: "r1", who: "4120", text: "", tools: [], crew: [], done: false, shift: 1, title: "t" });
const order = (): Order => ({ kind: "order", id: "o1", words: "fix", sent: "fix", added: [], level: 0, points: 0, mult: 1, mods: NO_MODS, model: "Default", images: [] });

function run(events: WorkEvent[], start = reply()): Reply {
  return events.reduce((r, e, i) => applyEvent(r, e, 1000 * (i + 1)), start);
}

describe("a shift", () => {
  it("hires, logs steps and finishes employees", () => {
    const r = run([
      { type: "hire", id: "a", task: "Write tests" },
      { type: "crewStep", id: "a", callId: "c1", verb: "Run", target: "pnpm test", diff: [] },
      { type: "crewStepDone", id: "a", callId: "c1", output: "1 failed", failed: true },
      { type: "crewThought", id: "a", text: "Fixing it." },
      { type: "crewTokens", id: "a", tokens: 1200 },
      { type: "crewTokens", id: "a", tokens: 900 },
      { type: "crewDone", id: "a", outcome: "done", summary: "All green." },
    ]);
    const [h] = r.crew;
    expect(h).toMatchObject({ status: "done", outcome: "done", tools: 1, tokens: 1200, result: "All green.", action: "Run · pnpm test" });
    expect(h?.log).toEqual([
      { kind: "step", callId: "c1", verb: "Run", target: "pnpm test", diff: [], done: true, failed: true, output: "1 failed" },
      { kind: "thought", text: "Fixing it." },
    ]);
  });

  it("sends the working crew home when the foreman is stopped", () => {
    const r = run([{ type: "hire", id: "a", task: "x" }, { type: "hire", id: "b", task: "y" }, { type: "crewDone", id: "b", outcome: "failed", summary: null }, { type: "cancelled" }]);
    expect(r.crew.map((h) => h.status)).toEqual(["home", "failed"]);
    expect(r).toMatchObject({ done: true, cut: true });
    expect(r.lost).toBeUndefined();
  });

  it("keeps the agent's own reason when an employee reports it stopped", () => {
    const r = run([{ type: "hire", id: "a", task: "Build AI caller" }, { type: "crewDone", id: "a", outcome: "stopped", summary: "Agent was stopped", reason: "killed: Agent was stopped" }]);
    expect(r.crew[0]).toMatchObject({ status: "stopped", outcome: "stopped", reason: "killed: Agent was stopped" });
    expect(r.crew[0]?.cutOff).toBeUndefined();
    expect(canSlip(r.crew[0]!)).toBe(true);
  });

  it("does not invent a reason when the agent gave none", () => {
    const r = run([{ type: "hire", id: "a", task: "x" }, { type: "crewDone", id: "a", outcome: "stopped", summary: null }]);
    expect(r.crew[0]).toMatchObject({ status: "stopped" });
    expect(r.crew[0]?.reason).toBeUndefined();
  });

  it("marks employees still working when the run ends as cut off, not sent home", () => {
    const r = run([{ type: "hire", id: "a", task: "x" }, { type: "hire", id: "b", task: "y" }, { type: "crewDone", id: "b", outcome: "done", summary: null }, { type: "done" }]);
    expect(r.crew.map((h) => h.status)).toEqual(["stopped", "done"]);
    expect(r.crew[0]).toMatchObject({ cutOff: true, outcome: "stopped" });
    expect(r.crew[0]?.reason).toMatch(/run ended/);
  });

  it("keeps the order working while employees run past the foreman's reply, and cuts nobody off when they finish", () => {
    const hired = [{ type: "hire", id: "a", task: "x" }, { type: "text", text: "started" }, { type: "usage", tokens: 10, costUsd: null }] as const;
    const running = run([...hired]);
    expect(running.done).toBeFalsy();
    expect(running.crew[0]?.status).toBe("working");
    const finished = run([...hired, { type: "crewDone", id: "a", outcome: "done", summary: "ok" }, { type: "text", text: "all done" }, { type: "done" }]);
    expect(finished.done).toBe(true);
    expect(finished.crew[0]).toMatchObject({ status: "done" });
    expect(finished.crew[0]?.cutOff).toBeUndefined();
  });

  it("marks employees cut off, not sent home, when the service is lost under the run", () => {
    const r = run([{ type: "hire", id: "a", task: "x" }, { type: "cancelled", lost: true }]);
    expect(r.crew[0]).toMatchObject({ status: "stopped", cutOff: true });
  });

  it("marks a reply the service lost under it, so it can be carried on", () => {
    expect(run([{ type: "cancelled", lost: true }])).toMatchObject({ done: true, cut: true, lost: true });
  });

  it("grades only finished employees, on tokens against the crew", () => {
    const r = run([
      { type: "hire", id: "a", task: "x" },
      { type: "hire", id: "b", task: "y" },
      { type: "hire", id: "c", task: "z" },
      { type: "crewTokens", id: "a", tokens: 500 },
      { type: "crewTokens", id: "b", tokens: 1500 },
      { type: "crewDone", id: "a", outcome: "done", summary: null },
      { type: "crewDone", id: "b", outcome: "done", summary: null },
    ]);
    const [a, b, c] = r.crew;
    if (!a || !b || !c) throw new Error("crew missing");
    expect(grade(a, r.crew)).toBe("A");
    expect(grade(b, r.crew)).toBe("F");
    expect(grade(c, r.crew)).toBe("–");
    expect(canSlip(c)).toBe(false);
  });
});

describe("the floor", () => {
  const start = (): FloorState => {
    const p = { ...freshProject(), fresh: false };
    return floorReducer({ projects: [] }, { type: "add", project: p });
  };

  it("runs an order and counts tokens and waste", () => {
    let s = start();
    const id = s.selectedId ?? "";
    const who = s.projects[0]?.foreman?.badge ?? "";
    s = floorReducer(s, { type: "order", projectId: id, order: order(), reply: { ...reply(), who } });
    expect(isBusy(s.projects[0]!)).toBe(true);
    for (const event of [
      { type: "session", id: "sess-1" },
      { type: "hire", id: "a", task: "x" },
      { type: "crewTokens", id: "a", tokens: 800 },
      { type: "crewDone", id: "a", outcome: "failed", summary: null },
      { type: "usage", tokens: 200, costUsd: 0.5 },
      { type: "done" },
    ] as WorkEvent[])
      s = floorReducer(s, { type: "event", projectId: id, replyId: "r1", event, now: 1 });
    const p = s.projects[0]!;
    expect(p.foreman?.sessionId).toBe("sess-1");
    expect(p.costUsd).toBe(0.5);
    expect(projectTokens(p)).toEqual({ total: 1000, wasted: 800 });
    expect(isBusy(p)).toBe(false);
    expect(currentShift(p)?.id).toBe("r1");
  });

  it("marks a fired employee as sent home by the boss, and clears its stopping state", () => {
    let s = start();
    const id = s.selectedId ?? "";
    s = floorReducer(s, { type: "order", projectId: id, order: order(), reply: reply() });
    s = floorReducer(s, { type: "event", projectId: id, replyId: "r1", event: { type: "hire", id: "a", task: "x" }, now: 1 });
    s = floorReducer(s, { type: "firing", projectId: id, helperId: "a", on: true });
    expect(currentShift(s.projects[0]!)?.crew[0]?.firing).toBe(true);
    s = floorReducer(s, { type: "event", projectId: id, replyId: "r1", event: { type: "crewDone", id: "a", outcome: "fired", summary: null }, now: 5 });
    const h = currentShift(s.projects[0]!)?.crew[0];
    expect(h).toMatchObject({ status: "home", outcome: "home", fired: true });
    expect(h?.firing).toBeUndefined();
  });

  it("clears only finished employees and scraps an order with its reply", () => {
    let s = start();
    const id = s.selectedId ?? "";
    s = floorReducer(s, { type: "order", projectId: id, order: order(), reply: reply() });
    s = floorReducer(s, { type: "event", projectId: id, replyId: "r1", event: { type: "hire", id: "a", task: "x" }, now: 1 });
    s = floorReducer(s, { type: "slip", projectId: id, helperIds: ["a"] });
    expect(currentShift(s.projects[0]!)?.crew[0]?.status).toBe("working");
    s = floorReducer(s, { type: "event", projectId: id, replyId: "r1", event: { type: "done" }, now: 2 });
    s = floorReducer(s, { type: "slip", projectId: id, helperIds: ["a"] });
    const h = currentShift(s.projects[0]!)?.crew[0];
    expect(h?.status).toBe("slipped");
    s = floorReducer(s, { type: "scrap", projectId: id, orderId: "o1" });
    expect(s.projects[0]!.messages.every((m) => "scrapped" in m && m.scrapped)).toBe(true);
    expect(lastOrder(s.projects[0]!)).toBeUndefined();
    if (h) expect(wasted(h, true)).toBe(h.tokens);
  });

  it("drops unstarted projects and keeps unfinished replies for the service to finish", () => {
    let s = start();
    const id = s.selectedId ?? "";
    s = floorReducer(s, { type: "order", projectId: id, order: order(), reply: reply() });
    s = floorReducer(s, { type: "add", project: freshProject() });
    const back = restore(s);
    expect(back.projects).toHaveLength(1);
    expect(back.selectedId).toBe(id);
    expect(back.projects[0]!.messages[1]).toMatchObject({ done: false });
  });

  it("counts the recorded events a reply has taken in, and only those", () => {
    let s = start();
    const id = s.selectedId ?? "";
    s = floorReducer(s, { type: "order", projectId: id, order: order(), reply: reply() });
    s = floorReducer(s, { type: "event", projectId: id, replyId: "r1", event: { type: "text", text: "a" }, now: 1, logged: true });
    s = floorReducer(s, { type: "event", projectId: id, replyId: "r1", event: { type: "paragraph" }, now: 2 });
    s = floorReducer(s, { type: "event", projectId: id, replyId: "r1", event: { type: "text", text: "b" }, now: 3, logged: true });
    expect(s.projects[0]!.messages[1]).toMatchObject({ text: "a\n\nb", seen: 2 });
  });

  it("keeps a new project with a folder or a name, but not one that only had unsent words", () => {
    let s = start();
    const typed = { ...freshProject(), draft: "fix the roads" };
    const named = { ...freshProject(), name: "roads", renamed: true };
    s = floorReducer(s, { type: "add", project: typed });
    s = floorReducer(s, { type: "add", project: named });
    s = floorReducer(s, { type: "add", project: freshProject() });
    const back = restore(s);
    expect(back.projects.map((p) => p.id)).toEqual([named.id, s.projects[3]!.id]);
    expect(isBlankDraft(typed)).toBe(false);
    expect(projectLabel(typed)).toBe("New project");
    expect(projectLabel(named)).toBe("roads");
  });
});

describe("the sidebar", () => {
  const said = (words: string, id: string): Order => ({ ...order(), id, words });
  const answered = (text: string, extra: Partial<Reply> = {}): Reply => ({ ...reply(), text, done: true, ...extra });

  it("heads a project with the boss's name for it, else its branch, else how the first order began", () => {
    const p = { ...freshProject(), fresh: false, messages: [said("make it fast\nplease", "o1"), answered("ok"), said("now make it pretty", "o2")] };
    expect(sessionTitle(p)).toBe("make it fast");
    expect(sessionTitle({ ...p, renamed: true, name: "Speed run" })).toBe("Speed run");
    expect(sessionTitle({ ...p, messages: [] })).toBe("No orders yet");
    expect(sessionTitle({ ...p, branch: { mode: "new", branch: "sweat/roads", pull: false, worktree: false } })).toBe("sweat/roads");
    expect(sessionTitle({ ...p, branch: { mode: "existing", branch: "dev", pull: false, worktree: true } })).toBe("dev");
    expect(sessionTitle({ ...p, branch: { mode: "existing", branch: "dev", pull: false, worktree: false } })).toBe("make it fast");
    expect(sessionTitle({ ...freshProject(), draft: "half typed" })).toBe("Drafting");
    expect(sessionTitle({ ...freshProject(), name: "Night Owl", bot: "bot-1" })).toBe("Night Owl");
  });

  it("cuts a long first order down to its first few words", () => {
    expect(firstWords("GET THESE THINGS WORKING RIGHT NOW OR ELSE!!!")).toBe("GET THESE THINGS WORKING RIGHT NOW…");
    expect(firstWords("fix it")).toBe("fix it");
    expect(firstWords("a, b, c, d, e, f, g")).toBe("a, b, c, d, e, f…");
  });

  it("files a project with an error or a failed employee under needs you", () => {
    const p = { ...freshProject(), fresh: false, messages: [said("go", "o1"), answered("", { error: "boom" })] };
    expect(sideBucket(p)).toBe("needs");
    expect(sideBucket({ ...p, messages: [said("go", "o1"), answered("fine")] })).toBe("idle");
    expect(sideBucket({ ...p, messages: [said("go", "o1"), reply()] })).toBe("working");
  });

  it("recaps the chat oldest first, keeping the newest when it runs long", () => {
    const recap = recapOf([said("first", "o1"), answered("one"), said("second", "o2"), answered("two")]);
    expect(recap).toBe("Boss: first\n\nForeman: one\n\nBoss: second\n\nForeman: two");
    const long = Array.from({ length: 40 }, (_, i) => said(`order ${i} ${"x".repeat(400)}`, `o${i}`));
    const cut = recapOf(long);
    expect(cut.length).toBeLessThanOrEqual(RECAP_CHARS);
    expect(cut).toContain("order 39");
    expect(cut).not.toContain("order 0 ");
  });

  it("starts every message box empty", () => {
    const sent: Project = { ...freshProject(), id: "a", fresh: false, draft: "work for 5 seconds ", messages: [{ ...order(), words: "work for 5 seconds" }] };
    const kept: Project = { ...freshProject(), id: "b", fresh: false, draft: "half a thought", messages: [{ ...order(), words: "work for 5 seconds" }] };
    const [a, b] = restore({ projects: [sent, kept], selectedId: "a" }).projects;
    expect(a?.draft).toBeUndefined();
    expect(b?.draft).toBeUndefined();
  });
});

describe("marking where tool calls fall in the text", () => {
  it("notes one mark per run of tool calls, and none before any words", () => {
    const r = run([
      { type: "tool", name: "Read", detail: "a" },
      { type: "text", text: "Looking." },
      { type: "tool", name: "Read", detail: "b" },
      { type: "tool", name: "Edit", detail: "c" },
      { type: "text", text: "Done." },
    ]);
    expect(r.marks).toEqual([8]);
  });
});

describe("a chat's context", () => {
  const events = (list: WorkEvent[]) => {
    const p = { ...freshProject(), fresh: false, foreman: { badge: "4120", sessionId: "s", shouts: 0 } };
    let s = floorReducer({ projects: [] }, { type: "add", project: p });
    s = floorReducer(s, { type: "order", projectId: p.id, order: order(), reply: { ...reply(), who: "4120", compact: true } });
    for (const event of list) s = floorReducer(s, { type: "event", projectId: p.id, replyId: "r1", event, now: 1 });
    return { s, id: p.id };
  };

  it("follows what the agent reports, keeping the window it gave earlier", () => {
    const { s } = events([
      { type: "context", tokens: 120_000, window: null },
      { type: "context", tokens: null, window: 1_000_000 },
    ]);
    expect(s.projects[0]?.context).toEqual({ tokens: 120_000, window: 1_000_000 });
  });

  it("notes a compaction on the reply and drops the old size when the new one isn't known", () => {
    const { s } = events([
      { type: "context", tokens: 180_000, window: 200_000 },
      { type: "compacted", before: 180_000, after: null },
    ]);
    expect(s.projects[0]?.context).toBeUndefined();
    expect(s.projects[0]?.messages.find((m): m is Reply => m.kind === "reply")?.compacted).toEqual({ before: 180_000, after: undefined });
  });

  it("is forgotten with the session", () => {
    const { s, id } = events([{ type: "context", tokens: 5000, window: null }]);
    const gone = floorReducer(s, { type: "foreman", projectId: id, foreman: { badge: "4120", shouts: 0 } });
    expect(gone.projects[0]?.context).toBeUndefined();
  });
});

describe("a message said to the foreman mid-order", () => {
  const events = (list: WorkEvent[]) => {
    const p = { ...freshProject(), fresh: false, foreman: { badge: "4120", shouts: 0 } };
    let s = floorReducer({ projects: [] }, { type: "add", project: p });
    s = floorReducer(s, { type: "order", projectId: p.id, order: order(), reply: { ...reply(), who: "4120" } });
    for (const event of list) s = floorReducer(s, { type: "event", projectId: p.id, replyId: "r1", event, now: 1, logged: true });
    return s.projects[0]!;
  };
  const said: WorkEvent = { type: "said", text: "what is the employee doing?", images: [] };
  const replies = (p: Project) => p.messages.filter((m): m is Reply => m.kind === "reply");

  it("shows as an order bubble with the foreman's answer in a reply of its own", () => {
    const p = events([{ type: "text", text: "On it. " }, said, { type: "text", text: "Sleeping." }, { type: "usage", tokens: 5, costUsd: 0.01 }, { type: "text", text: "Employee done." }]);
    expect(p.messages.map((m) => m.kind)).toEqual(["order", "reply", "order", "reply"]);
    expect(p.messages[2]).toMatchObject({ kind: "order", live: true, words: "what is the employee doing?", level: 0 });
    const [work, answer] = replies(p);
    expect(answer).toMatchObject({ asideOf: "r1", text: "Sleeping.", done: true });
    expect(work).toMatchObject({ text: "On it. Employee done.", done: false });
    expect(p.tokens).toBe(5);
  });

  it("keeps the employees and the end of the order on the work reply", () => {
    const p = events([said, { type: "hire", id: "a", task: "x" }, { type: "text", text: "Hm." }, { type: "done" }]);
    const [work, answer] = replies(p);
    expect(work?.crew).toHaveLength(1);
    expect(work?.done).toBe(true);
    expect(answer).toMatchObject({ text: "Hm.", done: true });
  });

  it("counts every event on the work reply, so a reopened window asks only for the rest", () => {
    const p = events([said, { type: "text", text: "a" }, { type: "usage", tokens: 1, costUsd: null }]);
    expect(replies(p)[0]?.seen).toBe(3);
  });

  it("ends an unanswered message when the next one comes, and when the order is cut", () => {
    const p = events([said, { type: "said", text: "and?", images: [] }, { type: "text", text: "Yes." }, { type: "cancelled" }]);
    const [, first, second] = replies(p);
    expect(first).toMatchObject({ text: "", done: true });
    expect(second).toMatchObject({ text: "Yes.", done: true, cut: true });
    expect(p.messages.filter((m) => m.kind === "order" && m.live).map((m) => m.id)).toEqual(["r1~o1", "r1~o2"]);
  });

  it("is not another shift: the chat is still busy with the work reply, and /scrap skips it", () => {
    const p = events([said]);
    expect(isBusy(p)).toBe(true);
    expect(lastOrder(p)?.id).toBe("o1");
  });
});
