import { describe, expect, it } from "vitest";
import { freshProject } from "../projects/floor";
import { BOT_TEMPLATES, type Bot } from "./bots";
import { ago, doing, groupOf, okShare } from "./room";

const NOW = 1_000_000_000;
const bot = (over: Partial<Bot> = {}): Bot => ({ ...BOT_TEMPLATES[0]!, status: "hire", ...over });
const teamProject = (name: string, pm: string, bots: string[]) => ({ ...freshProject(), id: name, name, team: { pm, bots } });

describe("the break room", () => {
  it("groups bots by where they are", () => {
    const projects = [teamProject("road", "intern", [])];
    expect(groupOf(bot({ status: "fired" }), projects)).toBe("fired");
    expect(groupOf(bot(), projects)).toBe("clock");
    expect(groupOf(bot({ id: "x", status: "bench" }), projects)).toBe("bench");
    expect(groupOf(bot({ id: "x" }), projects)).toBe("idle");
  });

  it("says what a bot on a team is doing", () => {
    const pm = bot({ id: "pm", name: "Sal" });
    const helper = bot({ id: "h" });
    const projects = [teamProject("road", "pm", ["h"]), teamProject("rail", "pm", ["h"]), teamProject("sea", "pm", ["h"])];
    expect(doing(pm, projects.slice(0, 1), NOW, [pm, helper])).toMatchObject({ head: "PM · road", sub: "Working when an order comes in." });
    expect(doing(helper, projects, NOW, [pm, helper])).toMatchObject({ head: "Helping Sal · road", sub: "And 2 more projects." });
  });

  it("tells an idle bot's last job", () => {
    const idle = bot({ id: "x", record: { orders: 1, tokens: 0, fired: 0, recent: [{ title: "Fix", where: "road", at: NOW - 3 * 3_600_000, ok: true }] } });
    expect(doing(idle, [], NOW, [idle])).toEqual({ head: "Idle 3h", sub: "Last job: “Fix” on road." });
    expect(doing(bot({ id: "y" }), [], NOW, [])).toEqual({ head: "Idle", sub: "New hire, no jobs yet." });
  });

  it("writes how long ago, up to weeks", () => {
    expect([0, 5 * 60_000, 2 * 86_400_000, 14 * 86_400_000].map((ms) => ago(NOW - ms, NOW))).toEqual(["just now", "5m ago", "2d ago", "2w ago"]);
  });

  it("measures the share of jobs done right", () => {
    expect(okShare([])).toBeUndefined();
    expect(okShare([{ title: "a", where: "", at: 0, ok: true }, { title: "b", where: "", at: 0, ok: false }])).toBe(0.5);
  });
});
