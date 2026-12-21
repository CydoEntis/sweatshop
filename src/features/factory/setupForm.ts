import type { FactorySetup, RepoView } from "../../shared/api";
import type { Provider } from "../../shared/types";

export const TRACKERS = [
  { value: "github", name: "GitHub issues", desc: "Uses your gh login. No key." },
  { value: "linear", name: "Linear", desc: "A personal API key, team optional." },
  { value: "plane", name: "Plane", desc: "Address, workspace and project." },
  { value: "files", name: "Markdown files", desc: "One .md file per ticket, in the repo." },
] as const;
export type Tracker = (typeof TRACKERS)[number]["value"];

/** The budget's quick picks; 0 is no limit. */
export const BUDGETS = [
  { value: 500_000, name: "500k" },
  { value: 1_000_000, name: "1M" },
  { value: 2_000_000, name: "2M" },
  { value: 5_000_000, name: "5M" },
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
/** The fill-ins the engine knows for branch names and the pull request footer. */
export const BRANCH_FIELDS = ["id", "slug", "key", "team", "number"] as const;
export const FOOTER_FIELDS = ["key", "id", "url"] as const;
/** A made-up ticket, to show what a branch name and footer come out as. */
const EXAMPLE: Record<string, string> = { id: "eng-442", slug: "dark-mode-flicker", key: "ENG-442", team: "eng", number: "442", url: "https://linear.app/acme/issue/ENG-442" };

/** A branch name or footer with the example ticket's values filled in. */
export const filled = (template: string) => template.replace(/\{(\w+)\}/g, (all, name: string) => EXAMPLE[name] ?? all);

export type Form = {
  repo: string;
  tracker: Tracker;
  /** Linear's team key or Plane's project identifier. */
  project: string;
  workspace: string;
  planeUrl: string;
  checks: string[];
  prepare: string[];
  /** Commands switched off: kept in view to switch back on, never run. */
  checksOff: string[];
  prepareOff: string[];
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
    checksOff: [],
    prepareOff: [],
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
    checksOff: [],
    prepareOff: [],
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

const textOrNull = (text: string) => text.trim() || null;

/** What the service saves for a form; `kept` holds what the form doesn't change, from the repo as it is. */
export function toSetup(form: Form, kept?: RepoView): FactorySetup {
  return {
    repo: form.repo,
    tracker: form.tracker,
    project: textOrNull(form.project),
    workspace: textOrNull(form.workspace),
    planeUrl: textOrNull(form.planeUrl),
    checks: form.checks.filter((c) => c.trim()),
    prepare: form.prepare.filter((c) => c.trim()),
    base: form.base,
    concurrency: form.concurrency,
    pauseAll: form.pauseAll,
    protectedPaths: form.protectedPaths,
    prFooter: textOrNull(form.prFooter),
    roundCap: form.roundCap,
    checkTimeoutS: form.checkTimeoutS,
    branch: form.branch.trim() || DEFAULT_BRANCH,
    provider: form.provider,
    model: form.model || null,
    effort: kept?.settings.effort ?? null,
    allow: kept?.settings.allow ?? [],
  };
}

/** The parts of a form that decide where tickets come from: a change means checking again. */
export const sourceOf = (form: Form) => [form.repo, form.tracker, form.project.trim(), form.workspace.trim(), form.planeUrl.trim()].join("\n");
