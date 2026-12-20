import { useEffect, useState } from "react";
import { accountState, canWork, HOW_TO } from "../lib/accounts";
import { accounts as checkAccounts, errorText, type Account, type Accounts } from "../lib/api";
import type { Provider } from "../lib/types";
import { MASCOT } from "./Brand";
import { AgentLogo } from "./Icons";

const AGENTS: Provider[] = ["claude", "codex"];
const COPIED_MS = 1400;

/** How the boss leaves the first-run screen: into a new project, a chat, or just looking around. */
export type WelcomeNext = "project" | "chat" | "look";

/**
 * The first-run screen: checks that Claude Code or Codex is installed and signed in, says how to
 * fix it when neither is, and lets the boss pick which one new foremen start as.
 */
export function Welcome({ agent, onDone }: { agent: Provider; onDone: (agent: Provider, next: WelcomeNext) => void }) {
  const [found, setFound] = useState<Accounts>();
  const [problem, setProblem] = useState<string>();
  const [tries, setTries] = useState(0);
  const [picked, setPicked] = useState<Provider>(agent);

  useEffect(() => {
    let live = true;
    setFound(undefined);
    setProblem(undefined);
    checkAccounts().then(
      (a) => {
        if (!live) return;
        setFound(a);
        // Start with one that works, when the usual pick doesn't.
        setPicked((p) => (canWork(a[p]) ? p : (AGENTS.find((id) => canWork(a[id])) ?? p)));
      },
      (e: unknown) => live && setProblem(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [tries]);

  const ready = AGENTS.some((id) => canWork(found?.[id]));
  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="welcome-in">
        <img className="empty-mark" src={MASCOT} alt="" draggable={false} />
        <h1 id="welcome-title" className="disp it">
          Welcome to the <span className="rage-word">Sweatshop</span>
        </h1>
        <p className="welcome-lead">
          You yell orders at a foreman. The foreman hires a crew to do the work. It runs Claude Code or Codex on this computer, with your own logins.
        </p>

        <div className="row-between welcome-head">
          <h2 className="welcome-h">Who's on the clock?</h2>
          <button type="button" className="btn-quiet small-btn" disabled={!found && !problem} onClick={() => setTries(tries + 1)}>
            Check again
          </button>
        </div>
        {problem && <p className="err small">{problem}</p>}
        <div className="welcome-agents" role="radiogroup" aria-label="New projects start with">
          {AGENTS.map((id) => (
            <AgentCard key={id} id={id} account={found?.[id]} picked={picked === id} onPick={() => setPicked(id)} />
          ))}
        </div>
        <GithubLine account={found?.github} />

        {found && !ready && <p className="welcome-warn">Neither one is ready yet. Set one up above and check again, or look around first: orders fail until one is signed in.</p>}
        <div className="welcome-actions">
          <button type="button" className="btn-hot" onClick={() => onDone(picked, "project")}>
            Open a project
          </button>
          <button type="button" className="btn-line" onClick={() => onDone(picked, "chat")}>
            Just chat
          </button>
          <span className="grow" />
          <button type="button" className="link-act" onClick={() => onDone(picked, "look")}>
            Look around first
          </button>
        </div>
      </div>
    </div>
  );
}

const PILL: Record<ReturnType<typeof accountState>, [string, string]> = {
  checking: ["Checking…", "#857B6F"],
  missing: ["Not installed", "#FF6B57"],
  in: ["Signed in", "#6FD6A8"],
  out: ["Signed out", "#FF9F1C"],
  unknown: ["Installed", "#B3A899"],
};

function AgentCard({ id, account, picked, onPick }: { id: Provider; account?: Account; picked: boolean; onPick: () => void }) {
  const how = HOW_TO[id];
  const state = accountState(account);
  const usable = canWork(account);
  const [text, color] = PILL[state];
  return (
    <div className={`welcome-agent${picked && usable ? " on" : ""}${usable ? "" : " off"}`}>
      <button type="button" role="radio" aria-checked={picked && usable} disabled={!usable} className="welcome-pick" onClick={onPick}>
        <AgentLogo provider={id} size={22} />
        <span className="col gap2 grow">
          <span className="strong">{how.name}</span>
          {account?.who && <span className="small dim">{account.who}</span>}
        </span>
        <span className="pill" style={{ color, borderColor: `${color}66` }}>
          {text}
        </span>
      </button>
      {state === "missing" && <Steps lines={[["Install it", how.install], ["then sign in", how.signIn]]} />}
      {state === "out" && <Steps lines={[["Sign in", how.signIn]]} />}
      {usable && <span className="tiny dim">{picked ? "New foremen start as this one." : "Pick to start new foremen as this one."}</span>}
    </div>
  );
}

/** Commands to run in a terminal, each with a copy button. */
function Steps({ lines }: { lines: [string, string][] }) {
  return (
    <div className="col gap6">
      {lines.map(([label, command]) => (
        <span key={command} className="welcome-step">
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
  return (
    <button
      type="button"
      className="btn-quiet small-btn"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setDone("copied"),
          () => setDone("failed"),
        )
      }
    >
      {done === "copied" ? "Copied" : done === "failed" ? "Couldn't copy" : "Copy"}
    </button>
  );
}

function GithubLine({ account }: { account?: Account }) {
  const how = HOW_TO.github;
  const state = accountState(account);
  return (
    <p className="small dim welcome-gh">
      Optional: the GitHub CLI lets you clone your repos from the project menu.{" "}
      {state === "in" && <span className="ok">Signed in{account?.who ? ` as ${account.who}` : ""}.</span>}
      {state === "missing" && (
        <>
          Install with <code>{how.install}</code>, then run <code>{how.signIn}</code>.
        </>
      )}
      {state === "out" && (
        <>
          Run <code>{how.signIn}</code> to sign in.
        </>
      )}
    </p>
  );
}
