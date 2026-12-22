import type { PermissionMode, Settings } from "../../shared/types";

/** The six first-run steps, in order. */
export const STEPS = [
  { id: "welcome", name: "Welcome", sub: "What this is" },
  { id: "agents", name: "Agents", sub: "Who does the work" },
  { id: "machines", name: "Machines", sub: "Where they work" },
  { id: "effects", name: "Effects", sub: "How loud it gets" },
  { id: "projects", name: "Projects", sub: "What they work on" },
  { id: "done", name: "Done", sub: "Clock in" },
] as const;

export type StepId = (typeof STEPS)[number]["id"];
const LAST = STEPS.length - 1;

/** Where the boss is, and the furthest step they've reached: steps before it show as done. */
export type Progress = { step: number; furthest: number };

const clamp = (n: number) => Math.min(Math.max(n, 0), LAST);

/** A saved step as a progress, so closing the window mid-setup resumes there. Junk starts over. */
export function resume(saved: unknown): Progress {
  const step = typeof saved === "number" && Number.isInteger(saved) ? clamp(saved) : 0;
  return { step, furthest: step };
}

export const advance = (p: Progress): Progress => {
  const step = clamp(p.step + 1);
  return { step, furthest: Math.max(p.furthest, step) };
};

export const back = (p: Progress): Progress => ({ ...p, step: clamp(p.step - 1) });

/** Jumps to any step already reached; further ones stay shut until Continue gets there. */
export const jump = (p: Progress, step: number): Progress => (step >= 0 && step <= p.furthest ? { ...p, step } : p);

export const isDone = (p: Progress, step: number) => step < p.furthest && step !== p.step;

/** What to save as the person moves, so closing the window resumes at the furthest step. */
export const progressPatch = (p: Progress): Pick<Settings, "setupStep"> => ({ setupStep: p.furthest });

/** Finishing and skipping both mean it's been through: it never opens by itself again. */
export const FINISHED: Pick<Settings, "onboarded" | "setupStep"> = { onboarded: true, setupStep: 0 };

/** Running it again from Settings starts from the first step. */
export const RERUN: Pick<Settings, "onboarded" | "setupStep"> = { onboarded: false, setupStep: 0 };

/**
 * Whether first-run has been through, from a save. Saves from before the flag existed that hold
 * any settings belong to someone who has been using the app, so they are not sent back through it.
 */
export function onboardedFrom(saved: Partial<Settings>): boolean {
  if (typeof saved.onboarded === "boolean") return saved.onboarded;
  return Object.keys(saved).length > 0;
}

export type Facts = {
  /** Claude Code or Codex is installed and signed in. */
  ready: boolean;
  machines: number;
  folder?: string;
};

/** The Continue button: it says what carrying on without choosing means. */
export function continueLabel(id: StepId, facts: Facts): string {
  switch (id) {
    case "welcome":
      return "Get started";
    case "agents":
      return facts.ready ? "Continue" : "Skip for now";
    case "machines":
      return facts.machines ? "Continue" : "Just this computer";
    case "projects":
      return facts.folder ? "Continue" : "Skip for now";
    default:
      return "Continue";
  }
}

export const MODE_NAMES: Record<PermissionMode, string> = {
  acceptEdits: "Edit files",
  auto: "Auto",
  plan: "Read only",
  bypassPermissions: "Full access",
};

export type SummaryRow = { label: string; value: string; step: StepId };

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
const capital = (word: string) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`;

/** The Done step's recap, one row per choice, each linking back to its step. */
export function summary(settings: Pick<Settings, "machines" | "effects" | "sound" | "permissionMode">, facts: Facts, agentName: string): SummaryRow[] {
  const machines = settings.machines.length ? `This computer + ${settings.machines.length} over SSH` : "This computer";
  return [
    { label: "Foreman", value: facts.ready ? agentName : "None signed in yet", step: "agents" },
    { label: "Machines", value: machines, step: "machines" },
    { label: "Effects", value: `${capital(settings.effects)} · sound ${settings.sound ? "on" : "off"}`, step: "effects" },
    { label: "Project", value: facts.folder ? folderName(facts.folder) : "None yet", step: "projects" },
    { label: "Permissions", value: MODE_NAMES[settings.permissionMode], step: "projects" },
  ];
}
