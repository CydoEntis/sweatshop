import { describe, expect, it } from "vitest";
import { codexEfforts } from "./models";

describe("codexEfforts", () => {
  it("keeps the levels Sweatshop offers, in its order", () => {
    expect(codexEfforts(["max", "low", "xhigh", "medium", "high"])).toEqual(["low", "medium", "high", "max"]);
    expect(codexEfforts(["minimal"])).toBeUndefined();
  });
});
