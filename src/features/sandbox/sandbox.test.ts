import { describe, expect, it } from "vitest";
import { guardOf, unavailable } from "./sandbox";

const support = { available: true, why: null };
const docker = { engine: "Docker", running: true, image: true, why: null };
const base = { provider: "claude" as const, permissionMode: "acceptEdits" as const, mode: "agent" as const, support, docker, remote: false };

describe("the sandbox shield", () => {
  it("is on for Claude Code's sandbox only where it runs", () => {
    expect(guardOf(base).on).toBe(true);
    expect(guardOf({ ...base, mode: "off" }).on).toBe(false);
    expect(guardOf({ ...base, support: { available: false, why: "install bubblewrap" } }).text).toContain("install bubblewrap");
    expect(guardOf({ ...base, remote: true }).on).toBe(false);
  });

  it("follows Codex's own sandbox, which full access turns off", () => {
    expect(guardOf({ ...base, provider: "codex", mode: "off" }).on).toBe(true);
    expect(guardOf({ ...base, provider: "codex", permissionMode: "bypassPermissions" }).on).toBe(false);
  });

  it("is on in a Docker box once Docker is ready, for either agent, even with full access", () => {
    expect(guardOf({ ...base, mode: "docker", provider: "codex", permissionMode: "bypassPermissions" }).on).toBe(true);
    expect(guardOf({ ...base, mode: "docker", docker: { ...docker, image: false, why: "Build the box once" } }).text).toContain("Build the box");
    expect(guardOf({ ...base, mode: "docker", remote: true }).on).toBe(false);
  });
});

describe("which sandboxes a new session can pick", () => {
  it("says why one can't be", () => {
    const p = { provider: "claude" as const, remote: false, support, docker };
    expect(unavailable("docker", p)).toBeUndefined();
    expect(unavailable("docker", { ...p, remote: true })).toMatch(/this computer/);
    expect(unavailable("docker", { ...p, docker: { ...docker, engine: null, why: "Install Docker" } })).toBe("Install Docker");
    expect(unavailable("agent", { ...p, support: { available: false, why: "Windows" } })).toBe("Windows");
    expect(unavailable("agent", { ...p, provider: "codex", support: { available: false, why: "Windows" } })).toBeUndefined();
  });
});
