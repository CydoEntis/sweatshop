import { describe, expect, it } from "vitest";
import { achievement } from "./achievements";
import { SHARE_SITES, shareText } from "./share";

describe("sharing an achievement", () => {
  const a = achievement("fire-1000")!;

  it("writes a post with the name, what it took and the tier", () => {
    expect(shareText(a, "Mythic")).toBe('🏆 Unlocked "Union Busted" (Mythic) in Sweatshop: Fire 1,000 foremen. Almost nobody gets this one. #Sweatshop #RagePrompting');
  });

  it("makes links of escaped text only, which the app agrees to open", () => {
    for (const site of SHARE_SITES) {
      const url = site.url(`it's (really) done! ~ "yes"`, "title");
      expect(url).toMatch(/^https:\/\//);
      expect(url).not.toMatch(/[\s"'<>`\\()!*~]/);
    }
  });
});
