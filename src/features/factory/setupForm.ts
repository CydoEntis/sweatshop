import type { RepoView } from "../../shared/api";
import type { Provider } from "../../shared/types";

export const TRACKERS = [
  { value: "github", name: "GitHub issues", desc: "The repo's issues, read with your gh login." },
  { value: "linear", name: "Linear", desc: "Read with a key from Settings, or the agent's own Linear connection." },
  { value: "plane", name: "Plane", desc: "Read with a key from Settings, or the agent's own Plane connection." },
  { value: "files", name: "Files in the repo", desc: "One Markdown file per ticket, in .factory/tickets/." },
] as const;
export type Tracker = (typeof TRACKERS)[number]["value"];

export const BUDGETS = [
  { value: 500_000, name: "500k tokens" },
  { value: 1_000_000, name: "1M tokens" },
  { value: 2_000_000, name: "2M tokens" },
  { value: 5_000_000, name: "5M tokens" },
  { value: 0, name: "No limit" },
];

export const MAX_JOBS = 6;
export const MAX_SEND_BACKS = 5;
export const CHECK_LIMITS = [
  { value: 600, name: "10 minutes" },
  { value: 1800, name: "30 minutes" },
  { value: 3600, name: "1 hour" },
  { value: 7200, name: "2 hours" },
];
export const DEFAULT_BRANCH = "factory/{id}-{slug}";
/** The repo dropdown's last option, which opens the folder picker. */
export const CHOOSE = "";

export type Form = {
  repo: string;
  tracker: Tracker;
  /** Linear's team key or Plane's project identifier. */
  project: string;
  workspace: string;
  planeUrl: string;
  checks: string[];
  prepare: string[];
  base: string | null;
  concurrency: number;
  pauseAll: boolean;
  protectedPaths: string[];
  provider: Provider;
  model: string;
  roundCap: number;
  checkTimeoutS: number;
  branch: string;
  prFooter: string;
};

/** What a section of the setup needs to read and change the form. */
export type FormEdit = { form: Form; set: (patch: Partial<Form>) => void };

export function blankForm(repo: string, provider: Provider): Form {
  return {
    repo,
    tracker: "github",
    project: "",
    workspace: "",
    planeUrl: "",
    checks: [],
    prepare: [],
    base: null,
    concurrency: 2,
    pauseAll: false,
    protectedPaths: [],
    provider,
    model: "",
    roundCap: 2,
    checkTimeoutS: 1800,
    branch: DEFAULT_BRANCH,
    prFooter: "",
  };
}

export function formOf(r: RepoView): Form {
  const c = r.config;
  return {
    repo: r.settings.path,
    tracker: TRACKERS.find((t) => t.value === c?.tracker)?.value ?? "github",
    project: c?.project ?? "",
    workspace: c?.workspace ?? "",
    planeUrl: c?.planeUrl ?? "",
    checks: c?.checks ?? [],
    prepare: c?.prepare ?? [],
    base: c?.base ?? null,
    concurrency: c?.concurrency ?? 2,
    pauseAll: c?.pauseAll ?? false,
    protectedPaths: c?.protectedPaths ?? [],
    provider: r.settings.provider,
    model: r.settings.model ?? "",
    roundCap: c?.roundCap ?? 2,
    checkTimeoutS: c?.checkTimeoutS ?? 1800,
    branch: c?.branch ?? DEFAULT_BRANCH,
    prFooter: c?.prFooter ?? "",
  };
}
