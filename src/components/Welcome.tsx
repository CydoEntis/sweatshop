import { useEffect, useState } from "react";
import { accountState, canWork, HOW_TO } from "../lib/accounts";
import { accounts as checkAccounts, errorText, type Account, type Accounts } from "../lib/api";
import { blankBot, finishBot, shuffleLook, TAG_COLOR, TAGS, type Bot } from "../lib/bots";
import { newId } from "../lib/floor";
import type { Provider, Settings } from "../lib/types";
import { BotPortrait } from "./BotPortrait";
import { MASCOT } from "./Brand";
import { AgentLogo } from "./Icons";
import { LookControls } from "./LookControls";
import { Skeleton } from "./Skeleton";

const AGENTS: Provider[] = ["claude", "codex"];
const COPIED_MS = 1400;

const STEPS = ["Agents", "Look", "First bot"] as const;

export type Setup = { agent: Provider; bot?: Bot };

/**
 * The first-run setup: checks that Claude Code or Codex is installed and signed in (and says how
 * to fix it when neither is), lets the boss pick a theme, UI size and effects, and builds their
 * first bot. It ends on the empty floor, with nothing opened.
 */
export function Welcome({
  agent,
  look,
  reducedBySystem,
  onLook,
  onDone,
}: {
  agent: Provider;
  look: Pick<Settings, "theme" | "uiScale" | "effects">;
  reducedBySystem: boolean;
  /** Changes the look right away, so the boss sees what they pick. */
  onLook: (patch: Partial<Pick<Settings, "theme" | "uiScale" | "effects">>) => void;
  onDone: (setup: Setup) => void;
}) {
  const [step, setStep] = useState(0);
  const [found, setFound] = useState<Accounts>();
  const [problem, setProblem] = useState<string>();
  const [tries, setTries] = useState(0);
  const [picked, setPicked] = useState<Provider>(agent);
  const [bot, setBot] = useState<Bot>(() => ({ ...blankBot(newId("bot")), status: "bench" }));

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
  const built = finishBot({ ...bot, provider: picked, personality: bot.line });
  const last = step === STEPS.length - 1;
  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="welcome-in">
        {step === 0 && <img className="empty-mark" src={MASCOT} alt="" draggable={false} />}
        <h1 id="welcome-title" className="disp it">
          {step === 0 && (
            <>
              Welcome to the <span className="rage-word">Sweatshop</span>
            </>
          )}
          {step === 1 && "Make it yours"}
          {step === 2 && (
            <>
              Hire your <span className="rage-word">first bot</span>
            </>
          )}
        </h1>
        <ol className="welcome-steps" aria-label="Setup steps">
          {STEPS.map((name, i) => (
            <li key={name} className={i === step ? "on" : i < step ? "done" : ""} aria-current={i === step ? "step" : undefined}>
              {name}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <>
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
            {found && !ready && <p className="welcome-warn">Neither one is ready yet. Set one up above and check again, or carry on: orders fail until one is signed in.</p>}
          </>
        )}

        {step === 1 && (
          <>
            <p className="welcome-lead">Pick how the shop looks. You can change all of it later in Settings → Look &amp; effects.</p>
            <LookControls look={look} reducedBySystem={reducedBySystem} onChange={onLook} />
          </>
        )}

        {step === 2 && (
          <>
            <p className="welcome-lead">Bots are characters who remember you. Chat with them, or put them on a project's crew. Give your first one a name and a personality.</p>
            <div className="welcome-bot">
              <div className="col gap8 welcome-bot-face">
                <BotPortrait look={bot.look} size={150} />
                <button type="button" className="btn-quiet small-btn" onClick={() => setBot({ ...bot, look: shuffleLook() })}>
                  Shuffle the look
                </button>
              </div>
              <div className="col gap10 grow">
                <label className="col gap4">
                  <span className="small strong">Name</span>
                  <input className="field" value={bot.name} maxLength={40} placeholder="Gary from Accounts" onChange={(e) => setBot({ ...bot, name: e.target.value })} />
                </label>
                <label className="col gap4">
                  <span className="small strong">What they're like</span>
                  <input className="field" value={bot.line} maxLength={120} placeholder="Says 'per my last email' a lot." onChange={(e) => setBot({ ...bot, line: e.target.value })} />
                </label>
                <div className="col gap4">
                  <span className="small strong">How they work</span>
                  <div className="seg seg-wide" role="radiogroup" aria-label="How they work">
                    {TAGS.map((t) => (
                      <button key={t} type="button" role="radio" aria-checked={bot.tag === t} className={bot.tag === t ? "on" : ""} style={bot.tag === t ? { color: TAG_COLOR[t] } : undefined} onClick={() => setBot({ ...bot, tag: t })}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                <span className="tiny dim">They go on the bench, where a foreman can hire them. The starter bots are there too.</span>
              </div>
            </div>
          </>
        )}

        <div className="welcome-actions">
          {step > 0 && (
            <button type="button" className="btn-line" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <span className="grow" />
          {last && (
            <button type="button" className="link-act" onClick={() => onDone({ agent: picked })}>
              Skip, build one later
            </button>
          )}
          <button
            type="button"
            className="btn-hot"
            disabled={last && !built}
            title={last && !built ? "Give your bot a name first" : undefined}
            onClick={() => (last ? onDone({ agent: picked, bot: built }) : setStep(step + 1))}
          >
            {last ? "Open the shop" : "Next"}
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
      {state === "checking" && <Skeleton rows={2} widths={["70%", "45%"]} label={`Checking ${how.name}`} />}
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
