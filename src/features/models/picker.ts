import type { ClaudeModel, CodexModel } from "../../shared/api";
import type { Effort, Provider } from "../../shared/types";
import { PROVIDERS } from "../../shared/ui/Icons";
import {
  agentEfforts,
  CLAUDE_MODELS,
  claudeChoices,
  EFFORTS,
  modelKey,
  type ModelChoice,
} from "./models";

/** The picker's tabs: favourites, then each agent's models. */
export type Tab = "fav" | Provider;
const TABS: Tab[] = ["fav", "claude", "codex"];
/** Past this many models a tab shows the first few and a "Show more". */
const COLLAPSE_OVER = 5;
export const SHOWN_COLLAPSED = 4;

export const choiceKey = (m: ModelChoice) => modelKey(m.provider, m.id);

function codexChoices(
  models: readonly CodexModel[] | undefined,
): ModelChoice[] {
  const fallback = models?.find((m) => m.isDefault);
  return [
    {
      provider: "codex",
      id: "",
      name: "Default",
      desc: "Let Codex pick",
      tag: "Recommended",
      efforts: fallback && agentEfforts(fallback.efforts),
    },
    // Older models go last, as on the Claude tab, so the newest stay at the top.
    ...[...(models ?? [])]
      .sort((a, b) => Number(a.older) - Number(b.older))
      .map((m) => ({
        provider: "codex" as const,
        id: m.id,
        name: m.name,
        desc: m.isDefault ? "Codex's default" : m.desc,
        tag: m.older ? "Older" : undefined,
        efforts: agentEfforts(m.efforts),
      })),
  ];
}

/** Every model the picker offers. Until Claude Code answers (or if it can't), its aliases stand in: they always work. */
export function allChoices(
  codex: readonly CodexModel[] | undefined,
  claude: readonly ClaudeModel[] | undefined,
): ModelChoice[] {
  return [
    ...(claude?.length ? claudeChoices(claude) : CLAUDE_MODELS),
    ...codexChoices(codex),
  ];
}

/** The models a search matches across every agent, or else the open tab's. */
export function tabChoices(
  all: readonly ModelChoice[],
  query: string,
  tab: Tab,
  favs: readonly string[],
): ModelChoice[] {
  if (query)
    return all.filter((m) =>
      `${m.name} ${m.desc} ${PROVIDERS[m.provider].label}`
        .toLowerCase()
        .includes(query),
    );
  if (tab === "fav") return all.filter((m) => favs.includes(choiceKey(m)));
  return all.filter((m) => m.provider === tab);
}

/** A long tab folds to its first few models until the boss asks for more; a search never folds. */
export const folds = (
  list: readonly ModelChoice[],
  more: boolean,
  query: string,
) => !more && !query && list.length > COLLAPSE_OVER;

/** The highlighted model: the one pointed at, else the one in use, else the first shown. */
export function highlightKey(
  shown: readonly ModelChoice[],
  pointed: string | undefined,
  current: string,
): string | undefined {
  const keys = shown.map(choiceKey);
  if (pointed && keys.includes(pointed)) return pointed;
  return keys.includes(current) ? current : keys[0];
}

/**
 * One reasoning level up or down among those the model takes. With none picked yet, a step
 * either way lands on medium.
 */
export function stepEffort(
  efforts: readonly Effort[] | undefined,
  current: Effort | undefined,
  step: number,
): Effort | undefined {
  const ids = EFFORTS.map((e) => e.id).filter(
    (id) => !efforts || efforts.includes(id),
  );
  const at = current
    ? ids.indexOf(current)
    : ids.indexOf("medium") - (step > 0 ? 1 : -1);
  return ids[Math.max(0, Math.min(ids.length - 1, at + step))];
}

export function nextTab(from: Tab, back: boolean): Tab {
  const i = TABS.indexOf(from);
  return TABS[(i + (back ? TABS.length - 1 : 1)) % TABS.length] ?? "claude";
}
