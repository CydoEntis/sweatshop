import { expect, it } from "vitest";
import { compactNumber, folderName } from "./format";

it("shortens big token counts", () => {
  expect(compactNumber(950)).toBe("950");
  expect(compactNumber(1_234)).toBe("1.2k");
  expect(compactNumber(25_400)).toBe("25k");
  expect(compactNumber(3_400_000)).toBe("3.4M");
});

it("names a folder by its last part on any OS", () => {
  expect(folderName("/home/me/game/")).toBe("game");
  expect(folderName("C:\\code\\game")).toBe("game");
});
