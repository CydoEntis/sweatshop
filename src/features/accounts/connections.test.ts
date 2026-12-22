import { describe, expect, it } from "vitest";
import { canFinish, parseScopes, readable, rowLine, toggleOff } from "./connections";

describe("connections", () => {
  it("flips a team off and back on", () => {
    expect(toggleOff([], "ENG")).toEqual(["ENG"]);
    expect(toggleOff(["ENG", "OPS"], "ENG")).toEqual(["OPS"]);
  });

  it("needs at least one team left on", () => {
    expect(canFinish(["ENG", "OPS"], ["ENG"])).toBe(true);
    expect(canFinish(["ENG", "OPS"], ["ENG", "OPS"])).toBe(false);
    expect(canFinish([], [])).toBe(false);
  });

  it("keeps only what is switched on", () => {
    const teams = [{ key: "ENG" }, { key: "OPS" }];
    expect(readable(teams, ["OPS"], (t) => t.key)).toEqual([{ key: "ENG" }]);
  });

  it("reads a bad or missing save as nothing remembered", () => {
    expect(parseScopes(null)).toEqual({});
    expect(parseScopes("{oops")).toEqual({});
    expect(parseScopes('{"linear":{"off":["OPS"]}}')).toEqual({ linear: { off: ["OPS"] } });
  });

  it("says who a row is connected as, or what it needs", () => {
    expect(rowLine("linear", true, "Cody · Acme")).toBe("Connected as Cody · Acme");
    expect(rowLine("github", false)).toMatch(/GitHub CLI/);
    expect(rowLine("plane", false)).toMatch(/address/);
  });
});
