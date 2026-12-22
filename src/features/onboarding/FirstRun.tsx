import { useEffect, useRef, useState } from "react";
import type { Provider, Settings } from "../../shared/types";
import { WORDMARK } from "../../shared/ui/Brand";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { useAccounts } from "../models/AccountBits";
import { canWork, HOW_TO } from "../models/accounts";
import { AGENTS, AgentsStep } from "./AgentsStep";
import { advance, back, continueLabel, FINISHED, isDone, jump, progressPatch, resume, STEPS, type Facts, type StepId } from "./setup";
import { DoneStep, EffectsStep, MachinesStep, Mascot, ProjectsStep, WelcomeStep } from "./FirstRunSteps";

const COPY: Record<StepId, { title: string; lead: string }> = {
  welcome: { title: "Welcome to the floor.", lead: "Sweatshop runs AI coding agents for you. You give the orders, a foreman hires employees, and they work in parallel while you watch. When they mess up, you get to yell." },
  agents: { title: "Who's working today?", lead: "Sweatshop drives the coding agents already on this computer. It looks for Claude Code and Codex and uses their own sign-in." },
  machines: { title: "Where should they work?", lead: "Agents run on this computer, or on any machine you reach over SSH. Connect GitHub or Linear if you want tickets and pull requests." },
  effects: { title: "How loud should it get?", lead: "Shouting at your agents sets how many employees the foreman hires. The effects are just for fun. Pick how much of it you want to see." },
  projects: { title: "Give them something to work on.", lead: "A project is a folder with a git repo. Agents work on their own branch, so your main branch stays clean until you merge." },
  done: { title: "You're on the clock.", lead: "Here's how the floor is set up. Open a project and give your first order." },
};

export type SetupResult = { folder?: string; hire: boolean };

/**
 * The first-run setup: six steps, each skippable, in a full window. It saves as it goes (the
 * settings it changes right away, and the furthest step, so closing the window resumes there) and
 * hands back what it can't do itself: the folder to open and whether to build a bot.
 */
export function FirstRun({ settings, reducedBySystem, onSettings, onFinish }: { settings: Settings; reducedBySystem: boolean; onSettings: (patch: Partial<Settings>) => void; onFinish: (result: SetupResult) => void }) {
  const [progress, setProgress] = useState(() => resume(settings.setupStep));
  const [folder, setFolder] = useState<string>();
  const accounts = useAccounts();
  const { found } = accounts;
  const body = useRef<HTMLDivElement>(null);
  const id = STEPS[progress.step]!.id;

  const go = (next: typeof progress) => {
    setProgress(next);
    onSettings(progressPatch(next));
  };
  // Start with an agent that works, when the usual pick doesn't.
  useEffect(() => {
    if (found && !canWork(found[settings.agent])) {
      const usable = AGENTS.find((a) => canWork(found[a]));
      if (usable) onSettings({ agent: usable });
    }
  }, [found]);
  useEffect(() => body.current?.scrollTo({ top: 0 }), [id]);

  const facts: Facts = { ready: AGENTS.some((a) => canWork(found?.[a])), machines: settings.machines.length, folder };
  const finish = (hire: boolean) => {
    onSettings(FINISHED);
    onFinish({ folder, hire });
  };
  const last = id === "done";
  const copy = COPY[id];
  const done = progress.furthest;

  return (
    <div className="setup" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <div className="setup-progress" aria-hidden>
        <i style={{ width: `${((done + 1) / STEPS.length) * 100}%` }} />
      </div>
      <nav className="setup-rail" aria-label="Setup steps">
        <img className="setup-word" src={WORDMARK} alt="Sweatshop" draggable={false} />
        <ol>
          {STEPS.map((s, i) => (
            <li key={s.id}>
              <button type="button" className={`setup-nav${i === progress.step ? " on" : ""}`} aria-current={i === progress.step ? "step" : undefined} disabled={i > done} onClick={() => go(jump(progress, i))}>
                <span className={`setup-badge${isDone(progress, i) ? " done" : ""}`}>{isDone(progress, i) ? <Stroke d={ICON.tick} size={13} width={3} /> : i + 1}</span>
                <span className="col gap2">
                  <span className="strong">{s.name}</span>
                  <span className="tiny dim">{s.sub}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <p className="tiny dim setup-note">Everything here lives in Settings later.</p>
      </nav>
      <main className="setup-main">
        <div className="setup-body" ref={body}>
          <div className="setup-in">
            <header className={`setup-head${id === "welcome" || last ? " hero" : ""}`}>
              {(id === "welcome" || last) && <Mascot size={96} />}
              <div className="col gap6">
                <span className="setup-label hot">{id === "welcome" ? "Welcome" : last ? "All set" : `Step ${progress.step + 1} of ${STEPS.length}`}</span>
                <h1 id="setup-title" className="disp it">
                  {copy.title}
                </h1>
                <p className="setup-lead">{copy.lead}</p>
              </div>
            </header>
            {id === "welcome" && <WelcomeStep />}
            {id === "agents" && <AgentsStep found={found} problem={accounts.problem} checking={accounts.checking} onRecheck={accounts.recheck} picked={settings.agent} onPick={(agent: Provider) => onSettings({ agent })} />}
            {id === "machines" && <MachinesStep settings={settings} onChange={onSettings} />}
            {id === "effects" && <EffectsStep settings={settings} reducedBySystem={reducedBySystem} onChange={onSettings} />}
            {id === "projects" && <ProjectsStep settings={settings} folder={folder} onFolder={setFolder} onChange={onSettings} />}
            {last && <DoneStep settings={settings} facts={facts} agentName={HOW_TO[settings.agent as keyof typeof HOW_TO]?.name ?? settings.agent} onGo={(step) => go(jump(progress, STEPS.findIndex((s) => s.id === step)))} onFinish={finish} />}
          </div>
        </div>
        <footer className="setup-foot">
          {!last && (
            <button type="button" className="link-act" onClick={() => finish(false)}>
              Skip setup
            </button>
          )}
          <span className="grow" />
          {progress.step > 0 && (
            <button type="button" className="btn-quiet" onClick={() => go(back(progress))}>
              <Stroke d={ICON.left} size={14} width={2.6} />
              Back
            </button>
          )}
          {!last && (
            <button type="button" className="setup-go" onClick={() => go(advance(progress))}>
              {continueLabel(id, facts)}
              <Stroke d={ICON.chevron} size={14} width={2.6} />
            </button>
          )}
        </footer>
      </main>
    </div>
  );
}
