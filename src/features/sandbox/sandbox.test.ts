import { describe, expect, it } from "vitest";
import { guardOf } from "./sandbox";

const base = { provider: "claude" as const, permissionMode: "acceptEdits" as const, sandbox: true, support: { available: true, why: null }, remote: false };

describe("the sandbox badge", () => {
  it("is on for Claude Code only when switched on and available here", () => {
    expect(guardOf(base).on).toBe(true);
    expect(guardOf({ ...base, sandbox: false }).on).toBe(false);
    expect(guardOf({ ...base, support: { available: false, why: "install bubblewrap" } }).text).toContain("install bubblewrap");
    expect(guardOf({ ...base, remote: true }).on).toBe(false);
  });

  it("follows Codex's own sandbox, which full access turns off", () => {
    expect(guardOf({ ...base, provider: "codex", sandbox: false }).on).toBe(true);
    expect(guardOf({ ...base, provider: "codex", permissionMode: "bypassPermissions" }).on).toBe(false);
  });
});
