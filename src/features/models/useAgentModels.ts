import { useEffect, useState } from "react";
import { claudeModels, codexModels, errorText } from "../../shared/api";
import type { Provider } from "../../shared/types";
import { allChoices } from "./picker";

/** `peek` is the answer if it's already in, without asking. */
type Once<T> = { get: () => Promise<T>; peek: () => T | undefined; forget: () => void };

function once<T>(load: () => Promise<T>): Once<T> {
  let pending: Promise<T> | undefined;
  let got: T | undefined;
  return {
    get: () =>
      (pending ??= load().then((value) => {
        got = value;
        return value;
      })),
    peek: () => got,
    forget: () => {
      pending = undefined;
      got = undefined;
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

/**
 * The models known right now, for code that can't wait on an agent to answer (a bot's session
 * starting). Asks in the background so the next call has the full list; until then Claude's
 * aliases and Codex's default stand in.
 */
export function knownChoices(provider: Provider) {
  const source = ASK[provider];
  if (!source.peek()) source.get().catch(() => source.forget());
  return allChoices(ASK.codex.peek(), ASK.claude.peek()).filter((m) => m.provider === provider);
}
