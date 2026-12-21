import { describe, expect, it } from "vitest";
import { BOT_TEMPLATES, type Bot } from "./bots";
import { activeTeam, MAX_ROUNDS, parseAssignments, pmPreamble, reportsPrompt, taskPrompt } from "./team";

const bot = (id: string): Bot => {
  const b = BOT_TEMPLATES.find((x) => x.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
};
const docs = bot("docs");
const cowboy = bot("cowboy");
const pm = bot("manager");

describe("parseAssignments", () => {
  it("matches names loosely, merges two tasks for one bot and reports strangers", () => {
    const text = [
      "Plan below.",
      "```assign\nto: docs guy\ntask: Fix the README.\nIt's stale.\n```",
      "```assign\nTo: Cowboy\nTask: Add the flag.\n```",
      "```assign\nto: Docs-Guy\ntask: Check CHANGELOG.md too.\n```",
      "```assign\nto: Steve\ntask: anything\n```",
      "```assign\nto: Cowboy\n```",
    ].join("\n");
    const { assignments, unknown } = parseAssignments(text, [docs, cowboy]);
    expect(assignments.map((a) => [a.bot.id, a.task])).toEqual([
      ["docs", "Fix the README.\nIt's stale.\n\nAlso:\nCheck CHANGELOG.md too."],
      ["cowboy", "Add the flag."],
    ]);
    expect(unknown).toEqual(["Steve"]);
  });

  it("finds nothing in a final answer", () => {
    expect(parseAssignments("All done, boss.", [docs]).assignments).toEqual([]);
  });
});

describe("team prompts", () => {
  it("tells the PM its team and the block format", () => {
    const text = pmPreamble(pm, [docs, cowboy], "/data/bots/manager/NOTES.md");
    expect(text).toContain("you are Middle Manager");
    expect(text).toContain("- Docs Guy (Careful)");
    expect(text).toContain("```assign\nto:");
    expect(text).toContain(`up to ${MAX_ROUNDS} rounds`);
  });

  it("gives a bot new to the project its preamble, and a returning one only the task", () => {
    expect(taskPrompt(docs, "Middle Manager", "Fix it", true)).toContain("you are Docs Guy");
    const again = taskPrompt(docs, "Middle Manager", "Fix it", false);
    expect(again).not.toContain("you are Docs Guy");
    expect(again).toContain("Your task from Middle Manager:\n\nFix it");
  });

  it("closes the last round", () => {
    const reports = [{ name: "Docs Guy", outcome: "done" as const, text: "Fixed." }];
    expect(reportsPrompt(reports, 1)).toContain("Hand out more work");
    const last = reportsPrompt(reports, MAX_ROUNDS, ["Steve"]);
    expect(last).toContain("don't hand out more work");
    expect(last).toContain("Not on your team, so nobody did their tasks: Steve.");
    expect(last).toContain("### Docs Guy: done\n\nFixed.");
  });
});

describe("activeTeam", () => {
  it("drops fired bots and the PM from the team, and fails when the PM is fired", () => {
    const fired = { ...cowboy, status: "fired" as const };
    expect(activeTeam({ pm: "manager", bots: ["docs", "cowboy", "manager"] }, [pm, docs, fired])?.bots.map((b) => b.id)).toEqual(["docs"]);
    expect(activeTeam({ pm: "manager", bots: [] }, [{ ...pm, status: "fired" }])).toBeUndefined();
  });
});
