import { afterEach, describe, expect, it, vi } from "vitest";
import { clearProblems, dismissProblem, problemsNow, reportError } from "./problems";

vi.mock("./api", async (real) => ({ ...(await real<typeof import("./api")>()), logProblem: vi.fn(() => Promise.resolve()) }));

afterEach(clearProblems);

describe("reportError", () => {
  it("keeps the newest first, with what went wrong", () => {
    reportError("Couldn't clone", "fatal: repository not found");
    reportError("Couldn't copy", new Error("denied"));
    expect(problemsNow().map((p) => [p.title, p.detail])).toEqual([
      ["Couldn't copy", "denied"],
      ["Couldn't clone", "fatal: repository not found"],
    ]);
  });

  it("counts a repeat instead of stacking it", () => {
    reportError("Couldn't save", "full");
    reportError("Couldn't save", "full");
    expect(problemsNow()).toHaveLength(1);
    expect(problemsNow()[0]?.count).toBe(2);
  });

  it("shows at most four, and dismisses one", () => {
    for (const n of [1, 2, 3, 4, 5]) reportError(`Problem ${n}`);
    expect(problemsNow().map((p) => p.title)).toEqual(["Problem 5", "Problem 4", "Problem 3", "Problem 2"]);
    dismissProblem(problemsNow()[0]!.id);
    expect(problemsNow()[0]?.title).toBe("Problem 4");
  });

  it("reads errors that aren't Error objects", () => {
    reportError("A", { message: "from an object" });
    reportError("B", { code: 5 });
    expect(problemsNow().map((p) => p.detail)).toEqual(['{"code":5}', "from an object"]);
  });
});
