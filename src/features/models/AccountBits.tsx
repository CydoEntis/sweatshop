import { useEffect, useState } from "react";
import { accounts as checkAccounts, errorText, type Accounts } from "../../shared/api";
import { ACCOUNT_PILL, HOW_TO, type AccountState } from "./accounts";

export function AccountPill({ state }: { state: AccountState }) {
  const { text, color } = ACCOUNT_PILL[state];
  return (
    <span className="pill" style={{ color, borderColor: `color-mix(in srgb, ${color} 40%, transparent)` }}>
      {text}
    </span>
  );
}

/** The commands that get a missing program going. */
export function InstallLine({ id }: { id: keyof Accounts }) {
  const how = HOW_TO[id];
  return (
    <>
      Install with <code>{how.install}</code>, then run <code>{how.signIn}</code>.
    </>
  );
}

/** Which programs are installed and signed in, asked again on `recheck`. */
export function useAccounts() {
  const [found, setFound] = useState<Accounts>();
  const [problem, setProblem] = useState<string>();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setFound(undefined);
    setProblem(undefined);
    checkAccounts().then(
      (a) => live && setFound(a),
      (e: unknown) => live && setProblem(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [tries]);
  return { found, problem, checking: !found && !problem, recheck: () => setTries((t) => t + 1) };
}
