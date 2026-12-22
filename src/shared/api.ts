import { Channel, invoke } from "@tauri-apps/api/core";
import type { AgentSkill, ChangedFile, Effort, Machine, PermissionMode, Provider, SandboxMode, WorkEvent } from "./types";

/** How the backend reaches another computer: ssh to this host. Undefined means this computer. */
export type Remote = { host: string; port?: number };
export const remoteOf = (machine?: Machine): Remote | undefined => (machine ? { host: machine.host, port: machine.port } : undefined);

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
  machine?: Remote;
  /** Codex skills the order calls; Claude Code reads its skill from the prompt's first line. */
  skills?: { name: string; path: string }[];
  /** A side question (/btw): a throwaway copy of the session with no tools. */
  side?: boolean;
  /** How the agent is fenced in. */
  sandbox?: SandboxMode;
};

/** What Claude Code's built-in commands do, for the menu; skills bring no description. */
const CLAUDE_BUILTINS: Record<string, string> = {
  compact: "Squash the chat history to free up context",
  context: "How full the context window is",
  usage: "How much of your plan's limits you've used",
  init: "Write a CLAUDE.md for this project",
  recap: "Recap the session so far",
  "security-review": "Security review of the pending changes",
};

/** The skills and commands the agent offers in this folder. */
export async function agentSkills(provider: Provider, folder: string, machine?: Remote): Promise<AgentSkill[]> {
  if (provider === "codex") return invoke<AgentSkill[]>("codex_skills", { folder, machine });
  const names = await invoke<string[]>("claude_commands", { folder, machine });
  return names.map((name) => ({ name, desc: CLAUDE_BUILTINS[name] }));
}

/** An event from the background service's record of a job, and when it happened (ms). */
type Stamped = { at: number; event: WorkEvent };
export type OnEvent = (event: WorkEvent, at: number) => void;

function channel(onEvent: OnEvent) {
  const ch = new Channel<Stamped>();
  ch.onmessage = (m) => onEvent(m.event, m.at);
  return ch;
}

/**
 * Runs an order in the background service and resolves once it has finished; its events arrive
 * through `onEvent` before that. Closing the window doesn't stop the order: `followJob` picks it
 * up again.
 */
export function runForeman(provider: Provider, run: Run, onEvent: OnEvent) {
  const { sessionId, ...rest } = run;
  const order = provider === "claude" ? run : { ...rest, threadId: sessionId };
  return invoke<void>("agent_run", { provider, run: order, onEvent: channel(onEvent) });
}

/** How following a job ended: it finished, the service running it died, or no service knows it. */
export type Followed = "ended" | "lost" | "unknown";
/** Follows an order the service ran while the window was closed, from its `from`th event on. */
export const followJob = (jobId: string, from: number, onEvent: OnEvent) => invoke<Followed>("agent_watch", { jobId, from, onEvent: channel(onEvent) });

export const stopJob = (jobId: string) => invoke<boolean>("stop_job", { jobId });
/** Fires one helper of a running order; false when the order is no longer running. */
export const stopHelper = (jobId: string, helperId: string) => invoke<boolean>("stop_helper", { jobId, helperId });

/** Says something to a running Claude foreman right away; false when it can't take it (the order is over, or the service is older). */
export const sayToForeman = (jobId: string, text: string, images: string[]) => invoke<boolean>("say_to_foreman", { jobId, text, images });

export type CodexModel = { id: string; name: string; desc: string; isDefault: boolean; older: boolean; efforts: string[] };
export const codexModels = () => invoke<CodexModel[]>("codex_models");
/** `older` models are the ones Claude Code itself tucks under "more" in its /model menu. */
export type ClaudeModel = { id: string; name: string; desc: string; older: boolean; efforts: string[] };
export const claudeModels = () => invoke<ClaudeModel[]>("claude_models");

export type GitInfo = { isRepo: boolean; branch: string | null; branches: string[] };
export const gitInfo = (folder: string, machine?: Remote) => invoke<GitInfo>("git_info", { folder, machine });

export type Prepare = { folder: string; mode: "new" | "existing"; branch: string; pull: boolean; worktree: boolean; machine?: Remote };
export const gitPrepare = (prepare: Prepare) => invoke<{ folder: string; note: string }>("git_prepare", { prepare });

export const gitCheckpoint = (folder: string, machine?: Remote) => invoke<string | null>("git_checkpoint", { folder, machine });

export type Scrapped = { restored: number; removed: number; backup: string };
export const gitScrap = (folder: string, tree: string, machine?: Remote) => invoke<Scrapped>("git_scrap", { folder, tree, machine });

/** `after` is the checkpoint of the files as the order left them; replies saved before it existed lack it. */
export type Changed = { top: string; files: ChangedFile[]; more: boolean; after?: string };
/** The files an order changed, from the checkpoint taken before it. */
export const gitChanged = (folder: string, tree: string, machine?: Remote) => invoke<Changed>("git_changed", { folder, tree, machine });
export type FileDiff = { text: string; binary: boolean; cut: boolean };
/** One file's changes between two checkpoints. */
export const gitFileDiff = (folder: string, from: string, to: string, path: string, machine?: Remote) => invoke<FileDiff>("git_file_diff", { folder, from, to, path, machine });

export type GhRepo = { fullName: string; description: string | null; private: boolean; pushedAt: string | null };
export type GhRepos = { state: "ok"; repos: GhRepo[] } | { state: "missing" } | { state: "signedOut"; detail: string };
export const githubRepos = () => invoke<GhRepos>("github_repos");

export type Cloned = { path: string; already: boolean };
/** `source` is owner/name on GitHub or an https or ssh address; the clone goes in a new folder inside `parent`. */
export const gitClone = (source: string, parent: string, machine?: Remote) => invoke<Cloned>("git_clone", { source, parent, machine });

export type Account = { installed: boolean; version: string | null; signedIn: boolean | null; who: string | null; detail: string | null };
export type Accounts = { claude: Account; codex: Account; github: Account };
export const accounts = () => invoke<Accounts>("accounts");

export type MachineStatus = { reachable: boolean; detail: string | null; claude: string | null; codex: string | null; git: string | null };
export const machineCheck = (host: string, port?: number) => invoke<MachineStatus>("machine_check", { check: { host, port } });

export type SshHost = { alias: string; hostName: string | null; user: string | null };
/** The named hosts in the boss's ~/.ssh/config. */
export const sshHosts = () => invoke<SshHost[]>("ssh_hosts");

export type RemoteDir = { path: string; home: string; isRepo: boolean; dirs: string[] };
/** A folder on another machine and the folders in it; its home folder without a path. */
export const remoteDirs = (machine: Remote, path?: string) => invoke<RemoteDir>("remote_dirs", { machine, path });

export const scratchDir = (machine?: Remote) => invoke<string>("scratch_dir", { machine });
/** A bot's own folder (made on first use), where its chats run and its notes file lives. */
export const botHome = (id: string) => invoke<string>("bot_home", { id });

export type Sent = { name: string; path: string };
/** Copies files from this computer into the project folder, wherever it lives. */
export const sendFiles = (paths: string[], folder: string, machine?: Remote) => invoke<Sent[]>("send_files", { paths, folder, machine });

/** Keeps a pasted picture as a file, so it can go with an order. */
export const savePaste = (bytes: Uint8Array) => invoke<string>("save_paste", bytes);

/** Keeps the picture on the clipboard, where the webview doesn't hand it over itself (Linux). */
export const pasteClipboardPicture = () => invoke<string | null>("paste_clipboard_picture");

/** Opens a site's "write a post" page in the browser; the app opens only those. */
export const openShare = (url: string) => invoke<void>("open_share", { url });
/** Opens an https page (a pull request, a ticket) in the browser. */
export const openWeb = (url: string) => invoke<void>("open_web", { url });
/** True on a desktop that puts its own title bar and buttons on the window, so the app should not draw a second set. */
export const desktopDrawsTitleBar = () => invoke<boolean>("desktop_draws_title_bar");
/** Saves an achievement card (a PNG) at a path the boss picked. */
export const saveCard = (bytes: Uint8Array, path: string) => invoke<void>("save_card", bytes, { headers: { path } });

export const downloadFile = (top: string, path: string, to: string, machine?: Remote) => invoke<void>("download_file", { top, path, to, machine });

export const imagePreview = (path: string) => invoke<string>("image_preview", { path });

/** Writes a line in the window's log, which the boss can copy from Settings → Updates. */
/* ——— The factory: tickets in, pull requests out. The background service works the jobs; the
   window reads their files and tells the service what the user decided. ——— */

export type FactoryStage = "intake" | "spec" | "build" | "review" | "approve" | "needs-human" | "done";
export type Mark = "running" | "pass" | "fail" | "escalate";
export type FactoryJob = {
  id: string;
  slug: string;
  title: string;
  ticket: { source: string; key: string; url: string | null };
  stage: FactoryStage;
  risk: "low" | "medium" | "high" | null;
  flags: string[];
  pr: number | null;
  branch: string | null;
  rounds: Record<string, Mark>[];
  tokens: number;
  elapsed_s: number;
  needs_human: { from: FactoryStage; reason: "spec-approval" | "escalated" | "round-cap"; note: string | null } | null;
  outcome: "ready" | "merged" | "rejected" | "closed" | null;
  files: string[];
};
export type StationRun = { label: string; runId: string; provider: Provider; started: number; tokens: number };
export type JobNotes = { stalled: string | null; runs: StationRun[]; finished: number | null; roundsSeen: number };
export type JobView = {
  dir: string;
  job: FactoryJob | null;
  broken: string | null;
  notes: JobNotes;
  reviewers: string[];
  choices: { to: FactoryStage; label: string }[];
  needsTicket: boolean;
};
export type RepoSettings = { path: string; provider: Provider; model: string | null; effort: Effort | null; allow: string[] };
export type FactoryConfig = {
  tracker: string;
  project: string | null;
  workspace: string | null;
  planeUrl: string | null;
  checks: string[];
  prepare: string[];
  base: string | null;
  concurrency: number;
  pauseAll: boolean;
  protectedPaths: string[];
  /** Send-backs before a job waits for you. */
  roundCap: number;
  checkTimeoutS: number;
  branch: string;
  prFooter: string | null;
};
export type RepoView = { settings: RepoSettings; name: string; config: FactoryConfig | null; web: string | null; problem: string | null; jobs: JobView[] };
export type FloorView = {
  floor: { paused: boolean; waitingUntil: number | null; waitingWhy: string | null; budget: number | null; sandbox?: SandboxMode };
  repos: RepoView[];
  spent: number;
  active: string[];
};
export type FactoryAct =
  | { do: "handIn"; repo: string; text: string; pasted?: boolean; ticket?: PickedTicket }
  | { do: "goOn"; job: string; to: FactoryStage; note?: string }
  | { do: "paste"; job: string; text: string }
  | { do: "retry"; job: string }
  | { do: "pause"; paused: boolean }
  | { do: "budget"; tokens: number | null }
  | { do: "sandbox"; mode: SandboxMode }
  | { do: "wake" };
export type HandedIn = { jobs: ({ job: string } | { error: string })[] };
export type ParsedTicket = { text: string; source: string | null; key: string | null; problem: string | null; onLine: boolean };
export type FactorySetup = {
  repo: string;
  tracker: string;
  project: string | null;
  workspace: string | null;
  planeUrl: string | null;
  checks: string[];
  prepare: string[];
  base: string | null;
  concurrency: number;
  pauseAll: boolean;
  protectedPaths: string[];
  prFooter: string | null;
  roundCap: number;
  checkTimeoutS: number;
  branch: string;
  provider: Provider;
  model: string | null;
  effort: Effort | null;
  allow: string[];
};
export type Suggested = { checks: string[]; prepare: string[]; base: string | null };

/** Where a station's instructions come from: Sweatshop's own, written here, or the repo's agent file. */
export type Pick = { kind: "builtIn"; name: string } | { kind: "custom"; text: string } | { kind: "repo"; name: string };
export type LineReviewer = { name: string; when: string | null; pick: Pick };
export type Line = { intake: Pick; spec: Pick; build: Pick; review: LineReviewer[]; approve: Pick };
export type LineView = { line: Line; builtIn: { name: string; instructions: string }[]; repoAgents: string[] };
export const factoryLine = (repo: string) => invoke<LineView>("factory_line", { repo });
export const factoryLineSave = (repo: string, line: Line) => invoke<void>("factory_line_save", { repo, line });

/** A ticket to pick from, before it's handed in. */
export type ListedTicket = {
  source: string;
  /** `93` for a GitHub issue, `ENG-412` for the rest. */
  key: string;
  title: string;
  status: string | null;
  /** The tracker's kind of state (Linear's `type`, Plane's `group`), where it has one. */
  statusType?: string | null;
  priority: string | null;
  labels: { name: string; color: string | null }[];
  assignees: string[];
  author: string | null;
  /** Null where the tracker doesn't say. */
  comments: number | null;
  updated: string | null;
  url: string | null;
};
/** A ticket handed in with the text the window already read from its tracker. */
export type PickedTicket = { source: string; key: string; url: string | null; title: string; text: string };
/** The trackers Sweatshop can keep a key for, in the system's secure store. */
export type KeyedTracker = "linear" | "plane";
export type TicketQuery = { search?: string; mine?: boolean; label?: string };
/** The trackers tickets are listed from. */
export type TicketSource = "github" | "linear" | "plane" | "files";
/**
 * A place in a tracker to list tickets from, whether or not a factory reads it: a repo's GitHub
 * issues or ticket files, a Linear team or project (neither is the whole workspace), a Plane
 * project.
 */
export type TicketSpot =
  | { tracker: "github"; repo: string }
  | { tracker: "files"; repo: string }
  | { tracker: "linear"; team?: string; project?: string }
  | { tracker: "plane"; address: string; workspace: string; project: string };
export const trackerTickets = (spot: TicketSpot, query: TicketQuery) => invoke<{ tickets: ListedTicket[]; more: boolean }>("tracker_tickets", { spot, query });
/** How many tickets are open at a place, counted by the tracker without listing them. */
export const trackerOpenCount = (spot: TicketSpot) => invoke<{ count: number; more: boolean }>("tracker_open_count", { spot });
export const trackerTicketText = (spot: TicketSpot, key: string) => invoke<string>("tracker_ticket_text", { spot, key });
export type LinearTeam = { key: string; name: string; projects: { id: string; name: string }[] };
/** The Linear teams the saved key can see, each with its projects still going. */
export const trackerLinearTeams = () => invoke<LinearTeam[]>("tracker_linear_teams");
export type PlaneProject = { identifier: string; name: string };
export const trackerPlaneProjects = (address: string, workspace: string) => invoke<PlaneProject[]>("tracker_plane_projects", { address, workspace });
export const factoryTicketLabels = (repo: string, source?: TicketSource) => invoke<{ name: string; color: string | null }[]>("factory_ticket_labels", { repo, source });
/** One open pull request, as `gh` reads it. Sweatshop only lists them; it never merges. */
export type Pull = {
  number: number;
  title: string;
  state: "open" | "merged" | "closed";
  branch: string;
  base: string;
  author: string | null;
  bot: boolean;
  draft: boolean;
  checks: { passed: number; failed: number; running: number };
  /** Null when the repo asks for no review. */
  review: "approved" | "changes" | "required" | null;
  updated: string | null;
  url: string | null;
  labels: { name: string; color: string | null }[];
  additions: number;
  deletions: number;
  files: number;
};
/** `repo` is `owner/name`. */
export type PullPage = { repo: string; pulls: Pull[]; more: boolean };
export type PullState = "open" | "merged" | "closed" | "all";
export const pullRequests = (folder: string, query: { search?: string; mine?: boolean; state?: PullState }, machine?: Remote) => invoke<PullPage>("pull_requests", { folder, machine, query });
/** What a pull request's preview shows beyond the list: its description, files and failing checks. */
export type PullDetail = { body: string; files: { path: string; additions: number; deletions: number }[]; failing: string[] };
export const pullDetail = (folder: string, number: number, machine?: Remote) => invoke<PullDetail>("pull_detail", { folder, machine, number });
/** Whether `gh` is installed, and who it's signed in as. */
export type GithubAccount = { installed: boolean; login: string | null; problem: string | null };
export const githubAccount = () => invoke<GithubAccount>("github_account");

/** Whether Claude Code can sandbox commands on this computer, and why not when it can't. */
export type SandboxSupport = { available: boolean; why: string | null };
export const sandboxSupport = () => invoke<SandboxSupport>("sandbox_support");

/** Docker (or Podman) for Docker sandboxes: installed, running, and the box built. */
export type ContainerStatus = { engine: string | null; running: boolean; image: boolean; why: string | null };
export const containerStatus = () => invoke<ContainerStatus>("container_status");
/** Builds the box; `fresh` starts from scratch, which also updates the agents inside. */
export const containerBuild = (fresh: boolean) => invoke<void>("container_build", { fresh });

/** The window's saves, as files in Sweatshop's data folder; see shared/saves.ts. */
export const savesLoad = () => invoke<Record<string, string> | null>("saves_load");
export const savesWrite = (name: string, text: string) => invoke<void>("saves_write", { name, text });
export const savesClear = () => invoke<void>("saves_clear");

/** Which trackers have a key saved; never the keys themselves. */
export const trackerKeys = () => invoke<KeyedTracker[]>("tracker_keys");
/** Tries the key, saves it in the secure store, and answers with whose it is. */
export const trackerKeySave = (tracker: KeyedTracker, key: string, planeUrl?: string) => invoke<string>("tracker_key_save", { tracker, key, planeUrl: planeUrl ?? null });
export const trackerKeyRemove = (tracker: KeyedTracker) => invoke<void>("tracker_key_remove", { tracker });

export const factoryFloor = () => invoke<FloorView>("factory_floor");
export const factoryFile = (job: string, name: string) => invoke<string>("factory_file", { job, name });
export const factoryAct = <T = { ok: true }>(act: FactoryAct) => invoke<T>("factory_act", { act });
export const factoryParse = (repo: string, text: string) => invoke<ParsedTicket[]>("factory_parse", { repo, text });
export const factorySetup = (setup: FactorySetup) => invoke<void>("factory_setup", { setup });
export const factoryRemove = (repo: string) => invoke<void>("factory_remove", { repo });
export const factorySuggest = (repo: string) => invoke<Suggested>("factory_suggest", { repo });
/** Whether the agent can read this tracker's tickets through its own connection to it. */
export const factoryTrackerCheck = (repo: string, tracker: string) => invoke<boolean>("factory_tracker_check", { repo, tracker });
/** Lists a source's open tickets for a repo with no factory yet, to show setup can read them. */
export const factoryTicketsTry = (repo: string, source: { tracker: string; project: string | null; workspace: string | null; planeUrl: string | null }) =>
  invoke<{ count: number; more: boolean }>("factory_tickets_try", { repo, source });
/** A folder's GitHub page, when its origin is on GitHub. */
export const factoryRepoWeb = (repo: string) => invoke<string | null>("factory_repo_web", { repo });

export const logProblem = (message: string) => invoke<void>("log_problem", { message });
/** The end of the window's and the service's logs, with tokens hidden. */
export const readLogs = () => invoke<string>("read_logs");

/** Tauri rejects with the command's error string; anything else is shown as best it can be. */
export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}
