import { describe, expect, it } from "vitest";
import { farJoin, farParent, farPath, farShown, isPathText, isRepoText, pushedAgo, recentMatching, matching } from "./folders";

it("fuzzy finds folders, with the closest match first", () => {
  expect(matching(["docs", "my-sweatshop", "sweatshop", "src"], "swsh")).toEqual(["sweatshop", "my-sweatshop"]);
  expect(matching(["a-s-r-c", "src"], "src")).toEqual(["src", "a-s-r-c"]);
});

const DAY = 86_400_000;

describe("folders", () => {
  it("tells a path from a repo address", () => {
    expect(isPathText("C:\\code")).toBe(true);
    expect(isPathText("~/code")).toBe(true);
    expect(isPathText("owner/name")).toBe(false);
    expect(isRepoText("owner/name")).toBe(true);
    expect(isRepoText("git@github.com:o/n.git")).toBe(true);
    expect(isRepoText("just words")).toBe(false);
  });

  it("filters recent folders and keeps the first few", () => {
    const recent = ["/a/One", "/a/two", "/b/three", "/c/4", "/c/5", "/c/6", "/c/7"];
    expect(recentMatching(recent, "o")).toEqual(["/a/One", "/a/two"]);
    expect(recentMatching(recent, "")).toHaveLength(6);
  });

  it("walks paths on another machine", () => {
    expect(farParent("/home/me/code")).toBe("/home/me");
    expect(farParent("/home")).toBe("/");
    expect(farJoin("/home/me/", "code")).toBe("/home/me/code");
    expect(farShown("/home/me/code", "/home/me")).toBe("~/code");
    expect(farShown("/home/me", "/home/me")).toBe("~");
    expect(farShown("/srv", "/home/me")).toBe("/srv");
    expect(farPath("~/code", "/home/me")).toBe("/home/me/code");
    expect(farPath("~", "/home/me")).toBe("/home/me");
    expect(farPath("/srv", "")).toBe("/srv");
    expect(farPath("code", "/home/me")).toBe("");
  });

  it("says how long ago a repo was pushed to", () => {
    const now = Date.parse("2026-06-01T00:00:00Z");
    const ago = (days: number) => new Date(now - days * DAY).toISOString();
    expect(pushedAgo(null, now)).toBe("");
    expect(pushedAgo(ago(0), now)).toBe("today");
    expect(pushedAgo(ago(12), now)).toBe("12d ago");
    expect(pushedAgo(ago(90), now)).toBe("3mo ago");
    expect(pushedAgo(ago(800), now)).toBe("2y ago");
  });
});
