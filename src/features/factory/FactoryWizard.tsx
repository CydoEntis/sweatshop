import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { errorText, factorySetup, factorySuggest, type RepoView } from "../../shared/api";
import { reportError } from "../../shared/problems";
import type { Provider } from "../../shared/types";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { Experimental } from "../../shared/ui/Experimental";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { blankForm, toSetup, type Form } from "./setupForm";
import { CommandsStep, RepoStep, ReviewStep, StepHead, TicketsStep } from "./SetupSteps";
import { useTicketReach } from "./ticketReach";

const STEPS = ["Repo", "Tickets", "Commands", "Start"] as const;
const LAST = STEPS.length - 1;

/**
 * A new factory in four steps: the repo, where its tickets come from (checked live), the
 * commands it runs, then a last look. Everything else starts from a default and is changed later
 * in Factory settings.
 */
export function FactoryWizard({ repos, folders, start, agent, budget, onStarted, onClose }: { repos: RepoView[]; folders: string[]; start?: string; agent: Provider; budget: number | null; onStarted: (repo: string) => void; onClose: () => void }) {
  const [form, setForm] = useState<Form>(() => blankForm(start ?? "", agent));
  const [step, setStep] = useState(0);
  const [keyText, setKeyText] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [extra, setExtra] = useState<string[]>([]);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const reach = useTicketReach(form);

  useEffect(() => {
    if (!form.repo) return;
    let live = true;
    factorySuggest(form.repo)
      .then((s) => live && setForm((f) => (f.repo === form.repo ? { ...f, checks: s.checks, prepare: s.prepare, checksOff: [], prepareOff: [], base: s.base } : f)))
      .catch((e: unknown) => reportError("Couldn't read the repo for its commands", e));
    return () => {
      live = false;
    };
  }, [form.repo]);

  const pick = (repo: string) => setForm((f) => ({ ...blankForm(repo, f.provider), tracker: f.tracker }));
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

  const ready = [Boolean(form.repo), reach.ok, true, !saving][step];
  const paths = [...new Set([...folders, ...repos.map((r) => r.settings.path), ...extra])];
  return (
    <div className="wz">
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
              <StepHead title="Where do its tickets come from?" sub="Sweatshop only reads tickets. It never edits, comments on or moves them." />
              <TicketsStep form={form} set={set} reach={reach.reach} keyText={keyText} onKey={setKeyText} onCheck={() => reach.check(keyText)} />
            </>
          )}
          {step === 2 && (
            <>
              <StepHead title="Commands it found" sub="Turn off any you don't want; add your own." />
              <CommandsStep form={form} set={set} />
            </>
          )}
          {step === 3 && <ReviewStep form={form} daily={budget} model={form.model || "default model"} onEdit={setStep} />}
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
          <button type="button" className="btn-cream" disabled={!ready} title={step === 1 && !reach.ok ? "Next needs a passing check" : undefined} onClick={() => setStep(step + 1)}>
            {step === LAST - 1 ? "Review" : "Next"}
            <Stroke d={ICON.chevron} size={11} width={2.8} />
          </button>
        ) : (
          <button type="button" className="btn-hot" disabled={!ready} onClick={() => void startIt()}>
            <Stroke d={ICON.factory} size={14} width={2} />
            {saving ? "Starting…" : "Start the factory"}
          </button>
        )}
      </footer>
    </div>
  );
}
