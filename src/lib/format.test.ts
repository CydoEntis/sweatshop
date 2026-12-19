import { describe, expect, it } from "vitest";
import { compactNumber, folderName, homePath, parentFolder, shortPaths } from "./format";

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

describe("shortPaths", () => {
  it("drops the project folder from Windows and Unix paths", () => {
    expect(shortPaths("Edit · C:\\dev\\app\\src\\a.ts", "C:\\dev\\app")).toBe("Edit · src\\a.ts");
    expect(shortPaths("Read · /home/me/app/src/a.ts and /home/me/app/b", "/home/me/app/")).toBe("Read · src/a.ts and b");
    expect(shortPaths("Run · pnpm test", "")).toBe("Run · pnpm test");
  });
});

it("homePath swaps the home folder for ~ on every system", () => {
  expect(homePath("/home/me/dev/game")).toBe("~/dev/game");
  expect(homePath("/Users/me/dev/game")).toBe("~/dev/game");
  expect(homePath("C:\\Users\\me\\dev\\game")).toBe("~\\dev\\game");
  expect(homePath("C:\\dev\\game")).toBe("C:\\dev\\game");
  expect(homePath("/srv/homework")).toBe("/srv/homework");
});

describe("parentFolder", () => {
  it("works with Windows and Unix paths", () => {
    expect(parentFolder("C:\\dev\\app")).toBe("C:\\dev");
    expect(parentFolder("C:\\dev\\")).toBe("C:\\");
    expect(parentFolder("/home/me/app")).toBe("/home/me");
    expect(parentFolder("/app")).toBe("/");
  });
});
