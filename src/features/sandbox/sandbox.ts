import type { SandboxSupport } from "../../shared/api";
import type { PermissionMode, Provider } from "../../shared/types";

export type Guarded = { on: boolean; text: string };

/** Whether an agent's commands run fenced in, and why, for the badge beside it. */
export function guardOf(p: { provider: Provider; permissionMode: PermissionMode; sandbox: boolean; support?: SandboxSupport; remote: boolean }): Guarded {
  if (p.remote) return { on: false, text: "Not sandboxed: it runs on another machine" };
  if (p.provider === "codex") {
    return p.permissionMode === "bypassPermissions" ? { on: false, text: "Not sandboxed: full access is on" } : { on: true, text: "Codex's own sandbox: it writes only in the project" };
  }
  if (!p.sandbox) return { on: false, text: "Not sandboxed: turn it on in Settings → Permissions" };
  if (!p.support) return { on: false, text: "Checking the sandbox…" };
  if (!p.support.available) return { on: false, text: `Not sandboxed: ${p.support.why ?? "this computer has no sandbox"}` };
  return { on: true, text: "Sandboxed: commands write only in the project and reach only code and package hosts" };
}
