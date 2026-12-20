import type { ContainerStatus, SandboxSupport } from "../../shared/api";
import type { PermissionMode, Provider, SandboxMode } from "../../shared/types";

export type Guarded = { on: boolean; text: string };

export const SANDBOX_MODES: { id: SandboxMode; title: string; short: string; desc: string }[] = [
  { id: "off", title: "No sandbox", short: "No sandbox", desc: "Commands run on your computer like yours do. Codex still uses its own sandbox." },
  {
    id: "agent",
    title: "Agent's sandbox",
    short: "Agent sandbox",
    desc: "Claude Code fences in its commands: writes stay in the project, and only GitHub and package registries are reachable. macOS and Linux.",
  },
  { id: "docker", title: "Docker box", short: "Docker box", desc: "The agent runs in a container that sees only this project and its own login. The internet stays open. Needs Docker or Podman." },
];

/** Why a mode can't be picked for a session here, if it can't. */
export function unavailable(mode: SandboxMode, p: { provider: Provider; remote: boolean; support?: SandboxSupport; docker?: ContainerStatus }): string | undefined {
  if (mode === "docker") {
    if (p.remote) return "Docker boxes run on this computer only.";
    if (p.docker && !p.docker.engine) return p.docker.why ?? "Docker isn't installed.";
  }
  if (mode === "agent" && p.provider === "claude") {
    if (p.remote) return "Claude Code's sandbox is only set up on this computer.";
    if (p.support && !p.support.available) return p.support.why ?? "This computer has no sandbox.";
  }
  return undefined;
}

/** Whether an agent's commands run fenced in, and why, for the shield beside it. */
export function guardOf(p: { provider: Provider; permissionMode: PermissionMode; mode: SandboxMode; support?: SandboxSupport; docker?: ContainerStatus; remote: boolean }): Guarded {
  if (p.mode === "docker") {
    if (p.remote) return { on: false, text: "Not sandboxed: Docker boxes run on this computer only" };
    if (p.docker && p.docker.why) return { on: false, text: `Docker box not ready: ${p.docker.why}` };
    return { on: true, text: "In a Docker box: it sees only this project and its own login" };
  }
  if (p.provider === "codex") {
    return p.permissionMode === "bypassPermissions" ? { on: false, text: "Not sandboxed: full access is on" } : { on: true, text: "Codex's own sandbox: it writes only in the project" };
  }
  if (p.mode === "off") return { on: false, text: "Not sandboxed. The sandbox is picked when a session starts." };
  if (p.remote) return { on: false, text: "Not sandboxed: it runs on another machine" };
  if (!p.support) return { on: false, text: "Checking the sandbox…" };
  if (!p.support.available) return { on: false, text: `Not sandboxed: ${p.support.why ?? "this computer has no sandbox"}` };
  return { on: true, text: "Sandboxed: commands write only in the project and reach only code and package hosts" };
}
