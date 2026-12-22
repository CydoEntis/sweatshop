import { describe, expect, it } from "vitest";
import type { Line, LineView } from "../../shared/api";
import { flaggedAreas, freshName, lineProblem, newReviewer, pickFrom, pickValue, reviewersText, shownText, whoWorks, workedBy, workerText } from "./lineEdit";

const line: Line = {
  intake: { kind: "builtIn", name: "intake" },
  spec: { kind: "builtIn", name: "spec-writer" },
  build: { kind: "builtIn", name: "builder" },
  review: [{ name: "code", when: null, pick: { kind: "builtIn", name: "code-reviewer" } }],
  approve: { kind: "builtIn", name: "approver" },
};
const view: LineView = {
  line,
  builtIn: [
    { name: "builder", instructions: "You build one job." },
    { name: "code-reviewer", instructions: "You review." },
  ],
  repoAgents: ["careful"],
};

describe("editing the line", () => {
  it("turns picks into dropdown values and back", () => {
    expect(pickValue({ kind: "repo", name: "careful" })).toBe("repo:careful");
    expect(pickFrom("repo:careful", line.build, view)).toEqual({ kind: "repo", name: "careful" });
    expect(pickFrom("builtIn:builder", { kind: "custom", text: "x" }, view)).toEqual({ kind: "builtIn", name: "builder" });
  });

  it("starts written instructions from the built-in ones", () => {
    expect(pickFrom("custom", line.build, view)).toEqual({ kind: "custom", text: "You build one job." });
    expect(pickFrom("custom", { kind: "custom", text: "mine" }, view)).toEqual({ kind: "custom", text: "mine" });
    expect(shownText(view, { kind: "repo", name: "careful" })).toBeUndefined();
  });

  it("names new reviewers apart", () => {
    expect(freshName([{ name: "extra", when: null, pick: line.build }])).toBe("extra-2");
    expect(newReviewer(line)).toEqual({ name: "extra", when: "extra", pick: { kind: "builtIn", name: "code-reviewer" } });
    expect(newReviewer(line, "ui", "frontend")).toEqual({ name: "ui", when: "frontend", pick: { kind: "builtIn", name: "reviewer-ui" } });
  });

  it("finds problems before saving", () => {
    expect(lineProblem(line)).toBeUndefined();
    expect(lineProblem({ ...line, review: [...line.review, { name: "Perf", when: null, pick: line.build }] })).toContain("lowercase");
    expect(lineProblem({ ...line, review: [...line.review, { ...line.review[0]! }] })).toContain("Two reviewers");
    expect(lineProblem({ ...line, build: { kind: "custom", text: " " } })).toContain("empty");
  });

  it("names who works a station and the areas intake can flag", () => {
    expect(workedBy({ kind: "repo", name: "careful" })).toBe("Agent file");
    expect(flaggedAreas({ ...line, review: [...line.review, { name: "ui", when: "ui", pick: line.intake }, { name: "ui2", when: "ui", pick: line.intake }] })).toEqual(["ui"]);
  });

  it("says who works each station on the floor", () => {
    expect(workerText({ kind: "builtIn", name: "builder" })).toBe("Sweatshop's built-in agent");
    expect(workerText({ kind: "custom", text: "Be careful." })).toBe("Your own instructions");
    expect(workerText({ kind: "repo", name: "careful" })).toBe(".claude/agents/careful.md");
    expect(whoWorks(line, "spec")).toBe("Sweatshop's built-in agent");
    expect(whoWorks(line, "review")).toBe("code reviewer");
  });

  it("lists the reviewers that always run, then the ones that join when flagged", () => {
    const review = [
      ...line.review,
      { name: "ui", when: "ui", pick: { kind: "builtIn" as const, name: "reviewer-ui" } },
      { name: "security", when: "security", pick: { kind: "repo" as const, name: "sec" } },
    ];
    expect(reviewersText(review)).toBe("code reviewer + ui, security when flagged, some yours");
    expect(reviewersText([])).toBe("No reviewer always runs");
  });
});
