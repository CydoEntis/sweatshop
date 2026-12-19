import { Channel, invoke } from "@tauri-apps/api/core";
import type { Effort, PermissionMode, Provider, WorkEvent } from "./types";

export type Run = {
  jobId: string;
  folder: string;
  prompt: string;
  /** The foreman's session (Claude Code) or thread (Codex), after its first order. */
  sessionId?: string;
  model?: string;
  effort?: Effort;
  permissionMode: PermissionMode;
  images: string[];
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

export type CodexModel = { id: string; name: string; isDefault: boolean; efforts: string[] };
export const codexModels = () => invoke<CodexModel[]>("codex_models");

export type GitInfo = { isRepo: boolean; branch: string | null; branches: string[] };
export const gitInfo = (folder: string) => invoke<GitInfo>("git_info", { folder });

export type Prepare = { folder: string; mode: "new" | "existing"; branch: string; pull: boolean; worktree: boolean };
export const gitPrepare = (prepare: Prepare) => invoke<{ folder: string; note: string }>("git_prepare", { prepare });

export const gitCheckpoint = (folder: string) => invoke<string | null>("git_checkpoint", { folder });

export type Scrapped = { restored: number; removed: number; backup: string };
export const gitScrap = (folder: string, tree: string) => invoke<Scrapped>("git_scrap", { folder, tree });

export type GhRepo = { fullName: string; description: string | null; private: boolean; pushedAt: string | null };
export type GhRepos = { state: "ok"; repos: GhRepo[] } | { state: "missing" } | { state: "signedOut"; detail: string };
export const githubRepos = () => invoke<GhRepos>("github_repos");

export type Cloned = { path: string; already: boolean };
/** `source` is owner/name on GitHub or an https or ssh address; the clone goes in a new folder inside `parent`. */
export const gitClone = (source: string, parent: string) => invoke<Cloned>("git_clone", { source, parent });

export type Account = { installed: boolean; version: string | null; signedIn: boolean | null; who: string | null; detail: string | null };
export type Accounts = { claude: Account; codex: Account; github: Account };
export const accounts = () => invoke<Accounts>("accounts");

export type MachineStatus = { reachable: boolean; detail: string | null; claude: string | null; codex: string | null };
export const machineCheck = (host: string, port?: number) => invoke<MachineStatus>("machine_check", { check: { host, port } });

export const scratchDir = () => invoke<string>("scratch_dir");

export const imagePreview = (path: string) => invoke<string>("image_preview", { path });

/** Tauri rejects with the command's error string; anything else is shown as best it can be. */
export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
