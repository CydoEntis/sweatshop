import { describe, expect, it } from "vitest";
import { department, parseAgentCommand, parseCommand, SKILLS, suggest, suggestAgent } from "./skills";

const skill = (id: string) => SKILLS.find((s) => s.id === id);

describe("skills", () => {
  it("suggests skills for a half-typed command", () => {
    expect(suggest("hello")).toEqual([]);
    expect(suggest("/sw").map((s) => s.id)).toContain("swarm");
    expect(suggest("/swarm 6")[0]?.id).toBe("swarm");
    expect(suggest("/swarm 6 add caching")).toEqual([]);
  });

  it("lists /clear as an immediate skill, not a modifier", () => {
    expect(suggest("/clea").map((s) => s.id)).toContain("clear");
    expect(parseCommand("/clear")).toMatchObject({ skill: { id: "clear", mod: false } });
  });

  it("lists /compact, and stops suggesting once its focus words start", () => {
    expect(suggest("/comp").map((s) => s.id)).toContain("compact");
    expect(suggest("/compact keep the API decisions")).toEqual([]);
  });

  it("parses a command, its number and the order after it", () => {
    expect(parseCommand("/swarm 6 add caching")).toEqual({ skill: skill("swarm"), count: 6, rest: "add caching" });
    expect(parseCommand("/review")).toEqual({ skill: skill("review"), count: undefined, rest: "" });
    expect(parseCommand("/nope")).toBe("unknown");
    expect(parseCommand("/rev", skill("review"))).toMatchObject({ skill: skill("review") });
    expect(parseCommand("fix it")).toBeUndefined();
  });

  it("guesses departments", () => {
    expect(department("Write tests for the parser")).toBe("QA");
    expect(department("Update the README")).toBe("Docs");
    expect(department("Fix the crash on start")).toBe("Fixes");
    expect(department("Restyle the layout")).toBe("Design");
    expect(department("Add caching")).toBe("Build");
  });
});

describe("agent skills", () => {
  const skills = [{ name: "code-review" }, { name: "anthropic-skills:pdf" }, { name: "review-agent", path: "/s/SKILL.md" }];

  it("suggests by prefix first, then by any match", () => {
    expect(suggestAgent("/rev", skills).map((s) => s.name)).toEqual(["review-agent", "code-review"]);
    expect(suggestAgent("/", skills)).toHaveLength(3);
    expect(suggestAgent("/code-review now", skills)).toEqual([]);
  });

  it("calls a skill only by its exact name, with the rest as arguments", () => {
    expect(parseAgentCommand("/Code-Review  the auth\nmodule", skills)).toEqual({ skill: skills[0], args: "the auth\nmodule" });
    expect(parseAgentCommand("/anthropic-skills:pdf", skills)?.args).toBe("");
    expect(parseAgentCommand("/code", skills)).toBeUndefined();
  });
});
