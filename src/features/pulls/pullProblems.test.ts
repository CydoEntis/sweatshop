import { describe, expect, it } from "vitest";
import { pullBanners, pullProblem, repoIn } from "./pullProblems";

const NOT_FOUND = "`gh pr list -R cubixai/Dash --state open --limit 51` failed: GraphQL: Could not resolve to a Repository with the name 'cubixai/Dash'. (repository)";

describe("pull problems", () => {
  it("tell a repo gh can't see from being offline", () => {
    expect(pullProblem(NOT_FOUND)).toBe("notFound");
    expect(pullProblem("error connecting to api.github.com")).toBe("offline");
    expect(pullProblem("dial tcp: lookup api.github.com: no such host\ncould not resolve host")).toBe("offline");
  });

  it("know the other cases", () => {
    expect(pullProblem("this project's origin isn't on GitHub, so it has no pull requests to list")).toBe("notGithub");
    expect(pullProblem("this project has no origin remote")).toBe("noRemote");
    expect(pullProblem("gh isn't installed or isn't on PATH")).toBe("noGh");
    expect(pullProblem("To get started with GitHub CLI, please run:  gh auth login")).toBe("signedOut");
    expect(pullProblem("API rate limit exceeded")).toBe("rateLimit");
    expect(pullProblem("something odd")).toBe("other");
  });

  it("read the repo out of gh's words", () => {
    expect(repoIn(NOT_FOUND)).toBe("cubixai/Dash");
    expect(repoIn("`gh pr list -R a/b --state open` failed")).toBe("a/b");
    expect(repoIn("nothing")).toBeUndefined();
  });

  it("make one banner per kind, with no command line in the headline", () => {
    const banners = pullBanners([
      { key: "1", name: "Dash", error: NOT_FOUND },
      { key: "2", name: "ui", error: "this project has no origin remote" },
      { key: "3", name: "api", error: NOT_FOUND.replace(/cubixai\/Dash/g, "cubixai/Api") },
      { key: "4", name: "x", error: "this project's origin isn't on GitHub, so it has no pull requests to list" },
    ]);
    expect(banners.map((b) => b.kind)).toEqual(["notFound", "noRemote"]);
    expect(banners[0]?.say).toBe("GitHub says it can't see cubixai/Dash, cubixai/Api.");
    expect(banners[0]?.keys).toEqual(["1", "3"]);
    expect(banners[1]?.say).toBe("ui has no GitHub remote, so there are no pull requests to list.");
    for (const b of banners) expect(`${b.say}${b.hint}`).not.toContain("gh pr list");
  });

  it("change a banner's id when the failure changes", () => {
    const a = pullBanners([{ key: "1", name: "Dash", error: NOT_FOUND }])[0];
    const b = pullBanners([{ key: "1", name: "Dash", error: "API rate limit exceeded" }])[0];
    expect(a?.id).not.toBe(b?.id);
  });
});
