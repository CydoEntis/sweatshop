import type { Effort, Project, Provider } from "./types";

export const EFFORTS: { id: Effort; name: string; desc: string }[] = [
  { id: "low", name: "Low", desc: "Quick answers, light thinking" },
  { id: "medium", name: "Medium", desc: "Balanced" },
  { id: "high", name: "High", desc: "Thinks it through before acting" },
  { id: "max", name: "Max", desc: "Thinks as long as it takes" },
];

/** A model as the picker lists it. An empty id means the agent's own default. */
export type ModelChoice = {
  provider: Provider;
  id: string;
  name: string;
  desc: string;
  tag?: string;
  /** The reasoning levels it takes, when the agent says; undefined means all of them. */
  efforts?: Effort[];
};

export const CLAUDE_MODELS: ModelChoice[] = [
  { provider: "claude", id: "", name: "Default", desc: "Let Claude Code pick per task", tag: "Recommended" },
  { provider: "claude", id: "opus", name: "Opus", desc: "Strongest reasoning, for big, gnarly changes", tag: "Best" },
  { provider: "claude", id: "sonnet", name: "Sonnet", desc: "Fast all-rounder for everyday work", tag: "Fast" },
  { provider: "claude", id: "haiku", name: "Haiku", desc: "Quick edits and lookups", tag: "Cheap" },
];

/** Which account each agent bills, so the picker can say whose money a model spends. */
export const BILLED: Record<Provider, string> = {
  claude: "Billed to your Claude plan",
  codex: "Billed to your Codex sign-in: your ChatGPT plan or API key",
};

/** Favourites are kept as "provider:model". */
export const modelKey = (provider: Provider, id: string) => `${provider}:${id}`;

export function modelName(project: Project): string {
  if (!project.model) return "Default";
  if (project.provider === "claude") return CLAUDE_MODELS.find((m) => m.id === project.model)?.name ?? project.model;
  return project.model;
}

export function modelLabel(project: Project): string {
  const effort = EFFORTS.find((e) => e.id === project.effort)?.name;
  return effort ? `${modelName(project)} · ${effort}` : modelName(project);
}

/** The levels a Codex model lists that Sweatshop offers; Codex's in-between ones (like "xhigh") are left out. */
export function codexEfforts(names: readonly string[]): Effort[] | undefined {
  const efforts = EFFORTS.map((e) => e.id).filter((id) => names.includes(id));
  return efforts.length ? efforts : undefined;
}
