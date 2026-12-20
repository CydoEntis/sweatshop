import { describe, expect, it } from "vitest";
import type { WorkEvent } from "../../shared/types";
import { botStream, notesFile } from "./botRun";

function stream() {
  const sent: WorkEvent[] = [];
  const sessions: string[] = [];
  return { sent, sessions, ...botStream("h1", (e) => sent.push(e), (id) => sessions.push(id)) };
}

describe("botStream", () => {
  it("turns words into thoughts, tool calls into steps, and the last words into the report", () => {
    const s = stream();
    s.onEvent({ type: "text", text: "Looking." });
    s.onEvent({ type: "paragraph" });
    s.onEvent({ type: "tool", name: "Read", detail: "a.ts" });
    s.onEvent({ type: "usage", tokens: 40, costUsd: null });
    s.onEvent({ type: "text", text: "Fixed it." });
    s.onEvent({ type: "session", id: "sess" });
    const end = s.finish();
    expect(end).toEqual({ outcome: "done", text: "Looking.\n\nFixed it.", tokens: 40 });
    expect(s.sessions).toEqual(["sess"]);
    expect(s.sent.map((e) => e.type)).toEqual(["crewThought", "crewStep", "crewTokens", "usage", "crewThought", "crewStepDone", "crewDone"]);
  });

  it("reports a failure with nothing said as failed", () => {
    const s = stream();
    s.fail("no program");
    expect(s.finish()).toMatchObject({ outcome: "failed", text: "no program" });
  });

  it("keeps the words and adds the error when the bot said something first", () => {
    const s = stream();
    s.onEvent({ type: "text", text: "Half done" });
    s.onEvent({ type: "error", message: "boom" });
    expect(s.finish()).toMatchObject({ outcome: "done", text: "Half done\n\nError: boom" });
  });

  it("reports a stopped bot as stopped", () => {
    const s = stream();
    s.onEvent({ type: "cancelled" });
    expect(s.finish().outcome).toBe("stopped");
  });
});

describe("notesFile", () => {
  it("uses the folder's own separator", () => {
    expect(notesFile("C:\\bots\\a")).toBe("C:\\bots\\a\\NOTES.md");
    expect(notesFile("/home/me/bots/a")).toBe("/home/me/bots/a/NOTES.md");
  });
});
