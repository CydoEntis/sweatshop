import { describe, expect, it } from "vitest";
import { helperTag, pickName } from "./names";

describe("names", () => {
  it("never repeats a name that is taken while the pool has free ones", () => {
    const taken = ["Ann", "Bo"];
    for (let i = 0; i < 20; i++) expect(pickName(["Ann", "Bo", "Cy"], taken)).toBe("Cy");
  });

  it("adds a suffix once every name is taken", () => {
    expect(pickName(["Ann"], ["Ann"], () => 0)).toBe("Ann Jr.");
    expect(pickName(["Ann"], ["Ann", "Ann Jr."], () => 0)).toBe("Ann II");
  });

  it("keeps the old numbered badges readable", () => {
    expect(helperTag("4417")).toBe("#4417");
    expect(helperTag("Kevin")).toBe("Kevin");
  });
});
