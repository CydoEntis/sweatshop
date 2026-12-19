import { describe, expect, it } from "vitest";
import { department, parseCommand, SKILLS, suggest } from "./skills";

const skill = (id: string) => SKILLS.find((s) => s.id === id);

describe("skills", () => {
  it("suggests skills for a half-typed command", () => {
    expect(suggest("hello")).toEqual([]);
    expect(suggest("/sw").map((s) => s.id)).toContain("swarm");
    expect(suggest("/swarm 6")[0]?.id).toBe("swarm");
    expect(suggest("/swarm 6 add caching")).toEqual([]);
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
