import { describe, expect, it } from "vitest";
import { compactNumber, firstLine, FOLDER_COLORS, folderColor, folderName, homePath, minSec, NO_FOLDER_COLOR, parentFolder, pickByName, plural, proseLine, shortAgo, shortPaths } from "./format";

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

describe("folderColor", () => {
  it("gives a name the same colour every time, and a folderless chat its own", () => {
    expect(folderColor("autobattler")).toBe(folderColor("autobattler"));
    expect(FOLDER_COLORS).toContain(folderColor("autobattler"));
    expect(folderColor("")).toBe(NO_FOLDER_COLOR);
  });
});

describe("short times", () => {
  it("reads like a sidebar", () => {
    expect(shortAgo(30_000)).toBe("now");
    expect(shortAgo(5 * 60_000)).toBe("5m");
    expect(shortAgo(3 * 3_600_000)).toBe("3h");
    expect(minSec(187_000)).toBe("3:07");
  });
});

it("counts in words", () => {
  expect([plural(1, "line"), plural(3, "line")]).toEqual(["1 line", "3 lines"]);
});

it("takes the first line", () => {
  expect([firstLine("one\ntwo"), firstLine("")]).toEqual(["one", ""]);
});

it("picks the same entry for the same name, and seeds pick apart", () => {
  const list = ["a", "b", "c", "d", "e"] as const;
  expect(pickByName("Kevin", list, 7)).toBe(pickByName("Kevin", list, 7));
  expect(new Set(["Kevin", "Gary", "Brenda", "Dale", "Todd"].map((n) => pickByName(n, list, 7))).size).toBeGreaterThan(1);
});

describe("proseLine", () => {
  it("previews a reply by its first line of prose, without Markdown marks or tables", () => {
    expect(proseLine("| Color | Wavelength |\n| --- | --- |\n| Red | 700 |\n\n**Why** it works: see [the docs](https://x.dev).")).toBe("Why it works: see the docs.");
    expect(proseLine("## Fixed it\nmore")).toBe("Fixed it");
    expect(proseLine("```ts\ncode\n```")).toBe("code");
    expect(proseLine("")).toBe("");
  });
});
