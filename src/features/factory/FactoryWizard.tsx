import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { errorText, factorySetup, factorySuggest, type RepoView } from "../../shared/api";
import { reportError } from "../../shared/problems";
import type { Provider } from "../../shared/types";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { Experimental } from "../../shared/ui/Experimental";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { blankForm, toSetup, type Form } from "./setupForm";
import { RepoStep, StartSummary, StepHead, TicketsStep } from "./SetupSteps";
import { useTicketReach } from "./ticketReach";

const STEPS = ["Repo", "Tickets and start"] as const;
const LAST = STEPS.length - 1;

/**
 * A new factory, in a modal over the app, in two steps: the repo, then where its tickets come from (checked live) and
 * Start. The setup and check commands found in the repo go in as they are, as clicking straight
 * through the old Commands step did; they, and everything else, are changed later in Factory
 * settings.
 */
export function FactoryWizard({ repos, folders, start, agent, budget, onStarted, onClose }: { repos: RepoView[]; folders: string[]; start?: string; agent: Provider; budget: number | null; onStarted: (repo: string) => void; onClose: () => void }) {
  const [form, setForm] = useState<Form>(() => blankForm(start ?? "", agent));
  const [step, setStep] = useState(0);
  /** Connecting an account swaps the step for its flow, so Back and Next wait for it. */
  const [connecting, setConnecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [extra, setExtra] = useState<string[]>([]);
  /** The repo whose commands have been looked for: Start waits for it, so they're not left out. */
  const [suggested, setSuggested] = useState<string>();
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const reach = useTicketReach(form);

  useEffect(() => {
    if (!form.repo) return;
    let live = true;
    factorySuggest(form.repo)
      .then((s) => live && setForm((f) => (f.repo === form.repo ? { ...f, checks: s.checks, prepare: s.prepare, checksOff: [], prepareOff: [], base: s.base } : f)))
      .catch((e: unknown) => reportError("Couldn't read the repo for its commands", e))
      .finally(() => live && setSuggested(form.repo));
    return () => {
      live = false;
    };
  }, [form.repo]);
  const found = suggested === form.repo;

  // Picking the repo already picked keeps the commands found in it: they're only looked for again
  // when the repo changes.
  const pick = (repo: string) => setForm((f) => (f.repo === repo ? f : { ...blankForm(repo, f.provider), tracker: f.tracker }));
  const choose = async () => {
    try {
      const folder = await openDialog({ directory: true, title: "Which repo gets a factory?" });
      if (typeof folder !== "string") return;
      setExtra((e) => (e.includes(folder) ? e : [...e, folder]));
      pick(folder);
    } catch (e) {
      reportError("Couldn't open the folder picker", e);
    }
  };

  const startIt = async () => {
    setSaving(true);
    setProblem(undefined);
    try {
      await factorySetup(toSetup(form));
      onStarted(form.repo);
    } catch (e) {
      setProblem(errorText(e));
      setSaving(false);
    }
  };

  const ready = !connecting && [Boolean(form.repo), reach.ok && found && !saving][step];
  const paths = [...new Set([...folders, ...repos.map((r) => r.settings.path), ...extra])];
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className="wz wz-modal" role="dialog" aria-modal="true" aria-label="Set up a factory">
      <header className="wz-top">
        <h1 className="disp it">Set up a factory</h1>
        <Experimental />
        <ol className="wz-steps">
          {STEPS.map((name, i) => (
            <li key={name} className={i === step ? "on" : i < step ? "done" : ""} aria-current={i === step ? "step" : undefined}>
              <span className="wz-n">{i + 1}</span>
              {name}
            </li>
          ))}
        </ol>
        <span className="grow" />
        <button type="button" className="icon-btn" aria-label="Close setup" title="Close setup" onClick={onClose}>
          <Stroke d={ICON.close} size={14} width={2.4} />
        </button>
      </header>
      <div className="wz-body scrolly">
        <div className="wz-page">
          {step === 0 && <RepoStep form={form} paths={paths} repos={repos} onPick={pick} onChoose={() => void choose()} />}
          {step === 1 && (
            <>
              <TicketsStep
                form={form}
                set={set}
                reach={reach.reach}
                onCheck={reach.check}
                onConnecting={setConnecting}
                head={<StepHead title="Where do its tickets come from?" sub="Sweatshop only reads tickets. It never edits, comments on or moves them." />}
                foot={<StartSummary form={form} daily={budget} found={found} />}
              />
            </>
          )}
          {problem && <ErrorNote className="small" lead="Couldn't start the factory" text={problem} />}
        </div>
      </div>
      <footer className="wz-foot">
        {step > 0 && (
          <button type="button" className="pg-btn" onClick={() => setStep(step - 1)}>
            <Stroke d={ICON.left} size={13} width={2.4} />
            Back
          </button>
        )}
        <span className="grow" />
        <span className="small faint">
          Step {step + 1} of {STEPS.length}
        </span>
        {step < LAST ? (
          <button type="button" className="btn-cream" disabled={!ready} onClick={() => setStep(step + 1)}>
            Next
            <Stroke d={ICON.chevron} size={11} width={2.8} />
          </button>
        ) : (
          <button type="button" className="btn-hot" disabled={!ready} title={!reach.ok ? "Start needs a passing check" : !found ? "Still looking for the repo's commands" : undefined} onClick={() => void startIt()}>
            <Stroke d={ICON.factory} size={14} width={2} />
            {saving ? "Starting…" : "Start the factory"}
          </button>
        )}
      </footer>
    </div>
    </div>
  );
}
