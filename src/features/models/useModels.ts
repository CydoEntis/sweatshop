import { useEffect, useState } from "react";
import { claudeModels, codexModels } from "../../shared/api";
import { reportError } from "../../shared/problems";
import type { Provider } from "../../shared/types";

/** The agents a factory or a bot can run on. */
export const AGENT_CHOICES = [
  { id: "claude", name: "Claude Code" },
  { id: "codex", name: "Codex" },
] as const satisfies readonly { id: Provider; name: string }[];

/** The current models an agent offers, for a model picker; empty until it answers. */
export function useModels(provider: Provider) {
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    let live = true;
    const load = provider === "codex" ? codexModels().then((m) => m.filter((x) => !x.older).map((x) => ({ id: x.id, name: x.name }))) : claudeModels().then((m) => m.filter((x) => !x.older).map((x) => ({ id: x.id, name: x.name })));
    load.then((m) => live && setModels(m)).catch((e: unknown) => reportError("Couldn't list the models", e));
    return () => {
      live = false;
    };
  }, [provider]);
  return models;
}
