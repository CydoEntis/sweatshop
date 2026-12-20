import { useEffect, useState } from "react";
import { claudeModels, codexModels, errorText } from "../../shared/api";

type Once<T> = { get: () => Promise<T>; forget: () => void };

function once<T>(load: () => Promise<T>): Once<T> {
  let pending: Promise<T> | undefined;
  return {
    get: () => (pending ??= load()),
    forget: () => {
      pending = undefined;
    },
  };
}

/**
 * Each agent is asked for its models once per run of the app: asking starts the agent's program,
 * and the list only changes when the agent is updated. A failed ask is tried again next time.
 */
export const ASK = { codex: once(codexModels), claude: once(claudeModels) };

export function useAgentModels<T>(source: Once<T>) {
  const [models, setModels] = useState<T>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    let live = true;
    source.get().then(
      (m) => live && setModels(m),
      (e: unknown) => {
        source.forget();
        if (live) setProblem(errorText(e));
      },
    );
    return () => {
      live = false;
    };
  }, [source]);
  return { models, problem };
}
