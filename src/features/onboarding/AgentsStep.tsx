import { useEffect, useState } from "react";
import { IconButton } from "../../shared/ui/IconButton";
import type { Account, Accounts } from "../../shared/api";
import type { Provider } from "../../shared/types";
import { AgentLogo } from "../../shared/ui/Icons";
import { Skeleton } from "../../shared/ui/Skeleton";
import { AccountPill, InstallLine } from "../models/AccountBits";
import { accountState, canWork, HOW_TO } from "../models/accounts";
import { ErrorNote } from "../../shared/ui/ErrorNote";

export const AGENTS: Provider[] = ["claude", "codex"];
const COPIED_MS = 1400;

/** Which agents are installed and signed in, which one new foremen start as, and how to fix the rest. */
export function AgentsStep({ found, problem, checking, onRecheck, picked, onPick }: { found?: Accounts; problem?: string; checking: boolean; onRecheck: () => void; picked: Provider; onPick: (id: Provider) => void }) {
  const ready = AGENTS.some((id) => canWork(found?.[id]));
  return (
    <>
      <div className="setup-state">
        <span className="setup-label">{checking ? "Looking" : ready ? "Found" : "None signed in"}</span>
        <IconButton icon="retry" label="Check again" disabled={checking} onClick={onRecheck} />
      </div>
      {problem && <ErrorNote className="small" text={problem} />}
      <div className="setup-agents" role="radiogroup" aria-label="New projects start with">
        {AGENTS.map((id) => (
          <AgentCard key={id} id={id} account={found?.[id]} picked={picked === id} onPick={() => onPick(id)} />
        ))}
      </div>
      <p className="small dim setup-gh">The foreman takes your orders and hires the crew. New projects start as the one you pick; you can switch per project.</p>
      <GithubLine account={found?.github} />
      {found && !ready && <p className="setup-warn">Neither one is ready yet. Set one up above and check again, or carry on: orders fail until one is signed in.</p>}
    </>
  );
}

function AgentCard({ id, account, picked, onPick }: { id: Provider; account?: Account; picked: boolean; onPick: () => void }) {
  const how = HOW_TO[id];
  const state = accountState(account);
  const usable = canWork(account);
  return (
    <div className={`setup-agent${picked && usable ? " on" : ""}${usable ? "" : " off"}`}>
      <button type="button" role="radio" aria-checked={picked && usable} disabled={!usable} className="setup-pick" onClick={onPick}>
        <AgentLogo provider={id} size={22} />
        <span className="col gap2 grow">
          <span className="strong">{how.name}</span>
          {account?.who && <span className="small dim">{account.who}</span>}
        </span>
        <AccountPill state={state} />
      </button>
      {state === "checking" && <Skeleton rows={2} widths={["70%", "45%"]} label={`Checking ${how.name}`} />}
      {state === "missing" && (
        <Commands
          lines={[
            ["Install it", how.install],
            ["then sign in", how.signIn],
          ]}
        />
      )}
      {state === "out" && <Commands lines={[["Sign in", how.signIn]]} />}
      {usable && <span className="tiny dim">{picked ? "New foremen start as this one." : "Pick to start new foremen as this one."}</span>}
    </div>
  );
}

/** Commands to run in a terminal, each with a copy button. */
function Commands({ lines }: { lines: [string, string][] }) {
  return (
    <div className="col gap6">
      {lines.map(([label, command]) => (
        <span key={command} className="setup-cmd">
          <span className="small dim">{label}</span>
          <code className="grow">{command}</code>
          <CopyButton text={command} />
        </span>
      ))}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState<"copied" | "failed">();
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(undefined), COPIED_MS);
    return () => window.clearTimeout(t);
  }, [done]);
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setDone("copied"),
      () => setDone("failed"),
    );
  return (
    <button type="button" className="btn-quiet small-btn" onClick={() => void copy()}>
      {done === "copied" ? "Copied" : done === "failed" ? "Couldn't copy" : "Copy"}
    </button>
  );
}

function GithubLine({ account }: { account?: Account }) {
  const state = accountState(account);
  return (
    <p className="small dim setup-gh">
      Optional: the GitHub CLI lets you clone your repos from the project menu.{" "}
      {state === "in" && <span className="ok">Signed in{account?.who ? ` as ${account.who}` : ""}.</span>}
      {state === "missing" && <InstallLine id="github" />}
      {state === "out" && (
        <>
          Run <code>{HOW_TO.github.signIn}</code> to sign in.
        </>
      )}
    </p>
  );
}
