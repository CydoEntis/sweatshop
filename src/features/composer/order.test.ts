import { describe, expect, it } from "vitest";
import { insertWords, planSubmit, sendPress, skillOptions, withLine, withQuote } from "./order";
import { SKILLS } from "./skills";

const review = SKILLS.find((s) => s.id === "review")!;
const agentSkills = [{ name: "code-review" }, { name: "deploy" }];

describe("order", () => {
  it("lists Sweatshop's skills, then the agent's not already named", () => {
    const opts = skillOptions("/", [{ name: "review" }, { name: "deploy" }]);
    expect(opts.filter((o) => o.kind === "agent").map((o) => o.skill.name)).toEqual(["deploy"]);
    expect(skillOptions("fix it", agentSkills)).toEqual([]);
  });

  it("sends plain words and paths as orders", () => {
    expect(planSubmit("fix the build", undefined, [])).toEqual({ kind: "send", words: "fix the build" });
    expect(planSubmit("/src/app.ts is broken", undefined, [])).toEqual({ kind: "send", words: "/src/app.ts is broken" });
  });

  it("calls the agent's own skill by name, or the one highlighted", () => {
    expect(planSubmit("/code-review auth", undefined, agentSkills)).toEqual({ kind: "send", words: "/code-review auth", agent: { skill: agentSkills[0], args: "auth" } });
    expect(planSubmit("/dep now", { kind: "agent", skill: agentSkills[1]! }, agentSkills)).toEqual({ kind: "send", words: "/dep now", agent: { skill: agentSkills[1], args: "now" } });
  });

  it("compacts when /compact is picked from the menu, the same as typing it", () => {
    const compact = SKILLS.find((s) => s.id === "compact")!;
    expect(planSubmit("/compact", undefined, [])).toEqual({ kind: "compact", focus: "" });
    expect(planSubmit("/com", { kind: "sweat", skill: compact }, [])).toEqual({ kind: "compact", focus: "" });
    expect(planSubmit("/compact keep the schema", undefined, [])).toEqual({ kind: "compact", focus: "keep the schema" });
  });

  it("runs Sweatshop's skills, the highlighted one for a half-typed name", () => {
    expect(planSubmit("/review", undefined, [])).toMatchObject({ kind: "skill", skill: review });
    expect(planSubmit("/rev", { kind: "sweat", skill: review }, [])).toMatchObject({ kind: "skill", skill: review });
    expect(planSubmit("/nope", undefined, [])).toEqual({ kind: "toast", text: "No skill called /nope." });
  });

  it("asks a side question only when there is one", () => {
    expect(planSubmit("/btw what broke?", undefined, [])).toEqual({ kind: "btw", question: "what broke?" });
    expect(planSubmit("/btw", undefined, [])).toEqual({ kind: "toast", text: "Type your question after /btw." });
  });

  it("puts spoken words, quotes and lines into the draft with the right spacing", () => {
    expect(insertWords("fix", 3, "it")).toBe("fix it");
    expect(insertWords("fix now", 4, "it")).toBe("fix it now");
    expect(insertWords("", 0, "hi")).toBe("hi");
    expect(withQuote("", "> said")).toBe("> said\n\n");
    expect(withQuote("look  ", "> said")).toBe("look\n\n> said\n\n");
    expect(withLine("", "copied a.txt")).toBe("copied a.txt");
    expect(withLine("see ", "copied a.txt")).toBe("see\ncopied a.txt");
  });

  it("reads which Enter sends and which sends now", () => {
    const enter = { key: "Enter", ctrlKey: false, metaKey: false, shiftKey: false };
    expect(sendPress(enter, "enter")).toBe("send");
    expect(sendPress({ ...enter, shiftKey: true }, "enter")).toBeUndefined();
    expect(sendPress(enter, "modEnter")).toBeUndefined();
    expect(sendPress({ ...enter, ctrlKey: true }, "modEnter")).toBe("send");
    expect(sendPress({ ...enter, metaKey: true, shiftKey: true }, "enter")).toBe("now");
    expect(sendPress({ ...enter, key: "a" }, "enter")).toBeUndefined();
  });
});
