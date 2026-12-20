import { describe, expect, it } from "vitest";
import { fileKind, splitPath } from "./fileKind";

describe("fileKind", () => {
  it("knows files by extension, whole name and case-blind", () => {
    expect(fileKind("src/App.TSX").lang).toBe("typescript");
    expect(fileKind("src-tauri/Cargo.toml").badge).toBe("RS");
    expect(fileKind("deploy/Dockerfile").lang).toBe("dockerfile");
    expect(fileKind(".env.local").badge).toBe("ENV");
  });

  it("gives a plain badge to what it doesn't know", () => {
    expect(fileKind("scripts/fake-ssh-dir/ssh")).toEqual({ badge: "", color: "#8C8276" });
    expect(fileKind(".hidden").badge).toBe("");
  });
});

describe("splitPath", () => {
  it("splits on either slash", () => {
    expect(splitPath("src/lib/a.ts")).toEqual({ dir: "src/lib/", name: "a.ts" });
    expect(splitPath("C:\\dev\\x.rs")).toEqual({ dir: "C:\\dev\\", name: "x.rs" });
    expect(splitPath("README.md")).toEqual({ dir: "", name: "README.md" });
  });
});
