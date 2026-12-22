import type { Effort, Project, Provider } from "../../shared/types";

export const EFFORTS: { id: Effort; name: string; desc: string }[] = [
  { id: "low", name: "Low", desc: "Quick answers, light thinking" },
  { id: "medium", name: "Medium", desc: "Balanced" },
  { id: "high", name: "High", desc: "Thinks it through before acting" },
  { id: "xhigh", name: "Extra high", desc: "Thinks hard, for tricky work" },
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

/**
 * Claude Code's model aliases, shown until it answers with its full list (and if it can't). Each
 * alias always means the newest model of that family.
 */
export const CLAUDE_MODELS: ModelChoice[] = [
  { provider: "claude", id: "", name: "Default", desc: "Let Claude Code pick per task", tag: "Recommended" },
  { provider: "claude", id: "fable", name: "Fable", desc: "For the toughest challenges", tag: "Top" },
  { provider: "claude", id: "opus", name: "Opus", desc: "Strongest everyday reasoning", tag: "Best" },
  { provider: "claude", id: "sonnet", name: "Sonnet", desc: "Fast all-rounder for everyday work", tag: "Fast" },
  { provider: "claude", id: "haiku", name: "Haiku", desc: "Quick edits and lookups", tag: "Cheap" },
];

/** The picker's Claude list from what Claude Code reported: newest first, older ones tagged. */
export function claudeChoices(models: readonly { id: string; name: string; desc: string; older: boolean; efforts: string[] }[]): ModelChoice[] {
  return [
    CLAUDE_MODELS[0] as ModelChoice,
    ...models.map((m) => ({ provider: "claude" as const, id: m.id, name: m.name, desc: m.desc, tag: m.older ? "Older" : undefined, efforts: agentEfforts(m.efforts) })),
  ];
}

/** A readable name for a model id with no listed name: "claude-opus-4-8" reads "Opus 4.8". */
export function prettyModel(id: string): string {
  const [family, ...version] = id.replace(/^claude-/, "").replace(/-\d{8}$/, "").split("-");
  if (!family) return id;
  const name = family.charAt(0).toUpperCase() + family.slice(1);
  return version.length ? `${name} ${version.join(".")}` : name;
}

/** Favourites are kept as "provider:model". */
export const modelKey = (provider: Provider, id: string) => `${provider}:${id}`;

export function modelName(project: Pick<Project, "provider" | "model">): string {
  if (!project.model) return "Default";
  if (project.provider === "claude") return CLAUDE_MODELS.find((m) => m.id === project.model)?.name ?? prettyModel(project.model);
  return project.model;
}

export function modelLabel(project: Project): string {
  const effort = EFFORTS.find((e) => e.id === project.effort)?.name;
  return `${modelName(project)} · ${effort ?? "Default"} reasoning`;
}

/** The levels a model lists that Sweatshop offers, in Sweatshop's order; others (like "minimal") are left out. */
export function agentEfforts(names: readonly string[]): Effort[] | undefined {
  const efforts = EFFORTS.map((e) => e.id).filter((id) => names.includes(id));
  return efforts.length ? efforts : undefined;
}
