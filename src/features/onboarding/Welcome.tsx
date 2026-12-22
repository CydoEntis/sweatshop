import { useEffect, useState } from "react";
import type { Provider } from "../../shared/types";
import { MASCOT } from "../../shared/ui/Brand";
import { blankBot, finishBot, type Bot } from "../bots/bots";
import { withStrength } from "../bots/strength";
import { useAccounts } from "../models/AccountBits";
import { canWork } from "../models/accounts";
import { knownChoices } from "../models/useAgentModels";
import { newId } from "../projects/floor";
import { LookControls, type Look } from "../settings/LookControls";
import { AGENTS, AgentsStep } from "./AgentsStep";
import { BotStep } from "./BotStep";

const STEPS = ["Agents", "Look", "First bot"] as const;
const LAST_STEP = STEPS.length - 1;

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
  look: Look;
  reducedBySystem: boolean;
  /** Changes the look right away, so the boss sees what they pick. */
  onLook: (patch: Partial<Look>) => void;
  onDone: (setup: Setup) => void;
}) {
  const [step, setStep] = useState(0);
  const accounts = useAccounts();
  const { found } = accounts;
  const [picked, setPicked] = useState<Provider>(agent);
  const [bot, setBot] = useState<Bot>(() => ({ ...blankBot(newId("bot")), status: "bench" }));

  // Start with one that works, when the usual pick doesn't.
  useEffect(() => {
    if (found) setPicked((p) => (canWork(found[p]) ? p : (AGENTS.find((id) => canWork(found[id])) ?? p)));
  }, [found]);

  const built = finishBot({ ...bot, provider: picked, personality: bot.line });
  const last = step === LAST_STEP;
  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className={`welcome-in${step === 1 ? " wide" : ""}`}>
        {step === 0 && <img className="empty-mark" src={MASCOT} alt="" draggable={false} />}
        <h1 id="welcome-title" className="disp it">
          <StepTitle step={step} />
        </h1>
        <ol className="welcome-steps" aria-label="Setup steps">
          {STEPS.map((name, i) => (
            <li key={name} className={i === step ? "on" : i < step ? "done" : ""} aria-current={i === step ? "step" : undefined}>
              {name}
            </li>
          ))}
        </ol>
        {step === 0 && <AgentsStep found={found} problem={accounts.problem} checking={accounts.checking} onRecheck={accounts.recheck} picked={picked} onPick={setPicked} />}
        {step === 1 && (
          <>
            <p className="welcome-lead">Pick how the shop looks. You can change all of it later in Settings → Look &amp; effects.</p>
            <LookControls look={look} reducedBySystem={reducedBySystem} onChange={onLook} />
          </>
        )}
        {step === 2 && <BotStep bot={bot} onBot={setBot} />}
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
            // The strength sets the model and reasoning for the agent picked in the first step.
            onClick={() => (last ? onDone({ agent: picked, bot: built && withStrength(built, built.tag, knownChoices(picked)) }) : setStep(step + 1))}
          >
            {last ? "Open the shop" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}

function StepTitle({ step }: { step: number }) {
  if (step === 0)
    return (
      <>
        Welcome to the <span className="rage-word">Sweatshop</span>
      </>
    );
  if (step === 1) return "Make it yours";
  return (
    <>
      Hire your <span className="rage-word">first bot</span>
    </>
  );
}
