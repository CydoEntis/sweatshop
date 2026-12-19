import { Channel, invoke } from "@tauri-apps/api/core";
import type { ChatTurn } from "./floor";
import type { PermissionMode, WorkEvent } from "./types";

export type KeySource = "env" | "saved" | "none";

export type ClaudeRun = {
  jobId: string;
  folder: string;
  prompt: string;
  sessionId?: string;
  model?: string;
  permissionMode: PermissionMode;
};

export type ChatRun = { jobId: string; model: string; messages: ChatTurn[] };

function channel(onEvent: (event: WorkEvent) => void) {
  const ch = new Channel<WorkEvent>();
  ch.onmessage = onEvent;
  return ch;
}

/** Resolves once the job has finished; its events arrive through `onEvent` before that. */
export const runClaude = (run: ClaudeRun, onEvent: (event: WorkEvent) => void) =>
  invoke<void>("claude_run", { run, onEvent: channel(onEvent) });

export const runChat = (run: ChatRun, onEvent: (event: WorkEvent) => void) =>
  invoke<void>("chat_stream", { run, onEvent: channel(onEvent) });

export const stopJob = (jobId: string) => invoke<boolean>("stop_job", { jobId });
export const listModels = () => invoke<string[]>("list_models");
export const keyStatus = () => invoke<KeySource>("key_status");
export const saveKey = (key: string) => invoke<KeySource>("save_key", { key });
export const clearKey = () => invoke<KeySource>("clear_key");

/** Tauri rejects with the command's error string; anything else is shown as best it can be. */
export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
