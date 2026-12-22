import { describe, expect, it } from "vitest";
import { codeKind, commandParts, tokenizeLog } from "./inlineCode";

describe("codeKind", () => {
  it("tells paths, links, constants and commands apart", () => {
    expect(codeKind("api/src/core/env.ts")).toBe("path");
    expect(codeKind("google-oauth.ts")).toBe("path");
    expect(codeKind("https://www.googleapis.com/token")).toBe("url");
    expect(codeKind("GOOGLE_CLIENT_ID")).toBe("const");
    expect(codeKind("git fetch origin main")).toBe("command");
    expect(codeKind("--no-verify")).toBe("command");
  });
  it("leaves ordinary words and values alone", () => {
    expect(codeKind("authorizeParams")).toBe("plain");
    expect(codeKind("access_type=offline")).toBe("plain");
    expect(codeKind("google calendar")).toBe("plain");
  });
});

describe("commandParts", () => {
  it("marks the program and the flags", () => {
    expect(commandParts("git commit -m msg").filter((p) => p.kind !== "arg" || p.text.trim()).map((p) => p.kind)).toEqual(["cmd", "arg", "flag", "arg"]);
  });
});

describe("tokenizeLog", () => {
  const kinds = (s: string) => tokenizeLog(s).filter((t) => t.kind !== "text").map((t) => `${t.kind}:${t.text}`);
  it("finds paths, quoted names and failure words", () => {
    expect(kinds("`git fetch origin main` failed: /usr/bin/git: no version")).toEqual(["quote:`git fetch origin main`", "bad:failed", "path:/usr/bin/git", "bad:no version"]);
  });
  it("keeps every character", () => {
    const s = "fatal: remote helper 'https' aborted session at /usr/lib/git-core/git-remote-https 3 times";
    expect(tokenizeLog(s).map((t) => t.text).join("")).toBe(s);
  });
});
