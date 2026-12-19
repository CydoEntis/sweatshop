import { Channel, invoke } from "@tauri-apps/api/core";
import type { PermissionMode, Provider, WorkEvent } from "./types";

export type Run = {
  jobId: string;
  folder: string;
  prompt: string;
  /** The foreman's session (Claude Code) or thread (Codex), after its first order. */
  sessionId?: string;
  model?: string;
  permissionMode: PermissionMode;
};

function channel(onEvent: (event: WorkEvent) => void) {
  const ch = new Channel<WorkEvent>();
  ch.onmessage = onEvent;
  return ch;
}

/** Resolves once the order has finished; its events arrive through `onEvent` before that. */
export function runForeman(provider: Provider, run: Run, onEvent: (event: WorkEvent) => void) {
  if (provider === "claude") return invoke<void>("claude_run", { run, onEvent: channel(onEvent) });
  const { sessionId, ...rest } = run;
  return invoke<void>("codex_run", { run: { ...rest, threadId: sessionId }, onEvent: channel(onEvent) });
}

export const stopJob = (jobId: string) => invoke<boolean>("stop_job", { jobId });

/** Tauri rejects with the command's error string; anything else is shown as best it can be. */
export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
