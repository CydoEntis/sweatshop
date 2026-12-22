import { describe, expect, it } from "vitest";
import { freshProject } from "../projects/floor";
import { alertFor } from "./notify";
import type { Helper, Project, Reply } from "../../shared/types";

const project = (extra: Partial<Project> = {}): Project => ({ ...freshProject(), name: "roblox-extraction", fresh: false, ...extra });
const reply = (extra: Partial<Reply> = {}): Reply => ({ kind: "reply", id: "r1", who: "Rosa", text: "", tools: [], crew: [], done: true, shift: 1, title: "t", startedAt: 0, ...extra });
const failedHelper = { status: "failed" } as Helper;

describe("alertFor", () => {
  it("says a project is done, with the reply's first line", () => {
    const a = alertFor(project(), reply({ text: "**Done.** Roads redone.\n\nMore below." }), "a1");
    expect(a).toMatchObject({ kind: "done", title: "roblox-extraction is done", body: "Done. Roads redone." });
  });

  it("asks for the boss on an error or a failed employee", () => {
    expect(alertFor(project(), reply({ error: "claude exited with 1\nmore" }), "a")).toMatchObject({ kind: "needs", body: "claude exited with 1" });
    expect(alertFor(project(), reply({ crew: [failedHelper, failedHelper] }), "a")?.body).toBe("2 employees failed.");
  });

  it("spots a question at the end, and names bots and PMs", () => {
    expect(alertFor(project(), reply({ text: "Did it.\nShip it now?" }), "a")).toMatchObject({ kind: "question", body: "Ship it now?" });
    // A bot's reply is a bot message, and its question is what the card shows.
    expect(alertFor(project({ bot: "senior" }), reply({ who: "Burnt-out Senior", text: "Did it.\nShip it now?" }), "a")).toMatchObject({ kind: "bot", title: "Burnt-out Senior replied", body: "Ship it now?" });
    expect(alertFor(project({ bot: "senior" }), reply({ who: "Burnt-out Senior", text: "ok" }), "a")?.title).toBe("Burnt-out Senior replied");
    expect(alertFor(project({ team: { pm: "manager", bots: [] } }), reply({ who: "Middle Manager", text: "ok" }), "a")?.title).toBe("Middle Manager and the team are done");
  });

  it("stays quiet for a stopped, unfinished or handover reply", () => {
    expect(alertFor(project(), reply({ cut: true }), "a")).toBeUndefined();
    expect(alertFor(project(), reply({ done: false }), "a")).toBeUndefined();
    expect(alertFor(project(), reply({ handover: true }), "a")).toBeUndefined();
  });
});
