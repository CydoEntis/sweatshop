import { useMemo, useState } from "react";
import type { Effort, Provider } from "../../shared/types";
import { AgentLogo, ICON, PROVIDERS, Stroke } from "../../shared/ui/Icons";
import { useDismiss } from "../../shared/ui/useClickAway";
import { EFFORTS, type ModelChoice } from "../models/models";
import { allChoices } from "../models/picker";
import { ASK, useAgentModels } from "../models/useAgentModels";
import { botModelName, COMMON_EFFORTS, effortName, fitEffort } from "./botModel";
import type { Bot } from "./bots";

type Which = "agent" | "model" | "effort";
type Option = { id: string; label: string; desc: string };
type Run = Pick<Bot, "provider" | "model" | "effort">;

const AGENTS: Provider[] = ["claude", "codex"];

/** Every model either agent lists, as the message box's picker does. */
export function useChoices(): ModelChoice[] {
  const codex = useAgentModels(ASK.codex);
  const claude = useAgentModels(ASK.claude);
  return useMemo(() => allChoices(codex.models, claude.models), [codex.models, claude.models]);
}

/** The levels a model takes: the ones it lists, else the usual three. */
const levels = (choice: ModelChoice | undefined): readonly Effort[] => choice?.efforts ?? COMMON_EFFORTS;

/**
 * The three property pills under a bot's name, each opening a small list with a line on every
 * option: Agent, Model, Reasoning. A pick calls `onChange` with what it changes.
 */
export function BotProps({ bot, onChange }: { bot: Run; onChange: (patch: Partial<Run>) => void }) {
  const choices = useChoices();
  const [open, setOpen] = useState<Which>();
  const ref = useDismiss<HTMLDivElement>(open !== undefined, () => setOpen(undefined));
  const ofAgent = choices.filter((m) => m.provider === bot.provider);
  const current = ofAgent.find((m) => m.id === bot.model);
  const options: Record<Which, Option[]> = {
    agent: AGENTS.map((id) => ({ id, label: PROVIDERS[id].label, desc: PROVIDERS[id].detail })),
    model: ofAgent.map((m) => ({ id: m.id, label: m.name, desc: m.desc })),
    effort: levels(current).map((id) => ({ id, label: effortName(id), desc: EFFORTS.find((e) => e.id === id)?.desc ?? "" })),
  };
  const now: Record<Which, string> = { agent: bot.provider, model: bot.model, effort: bot.effort ?? "" };
  const pick = (which: Which, id: string) => {
    setOpen(undefined);
    if (id === now[which]) return;
    if (which === "agent") onChange({ provider: id as Provider, model: "", effort: bot.effort });
    else if (which === "model") onChange({ model: id, effort: fitEffort(bot.effort, ofAgent.find((m) => m.id === id)?.efforts) });
    else onChange({ effort: id as Effort });
  };
  const pills: { which: Which; dot: string; label: string }[] = [
    { which: "agent", dot: "var(--orange)", label: PROVIDERS[bot.provider].label },
    { which: "model", dot: "var(--dim)", label: botModelName(bot, choices) },
    { which: "effort", dot: "var(--yellow)", label: `${effortName(bot.effort)} reasoning` },
  ];
  return (
    <div ref={ref} className="bp" role="group" aria-label="Agent, model and reasoning">
      {pills.map(({ which, dot, label }) => (
        <span key={which} className="bp-slot">
          <button type="button" className={`bp-pill${open === which ? " open" : ""}`} aria-haspopup="listbox" aria-expanded={open === which} onClick={() => setOpen(open === which ? undefined : which)}>
            {which === "agent" ? <AgentLogo provider={bot.provider} size={13} /> : <span className="bp-dot" style={{ background: dot }} />}
            {label}
            <Stroke d={ICON.down} size={10} width={2.5} />
          </button>
          {open === which && (
            <div className="bp-list pop-menu" role="listbox" aria-label={which}>
              {options[which].map((o) => (
                <button key={o.id} type="button" role="option" aria-selected={o.id === now[which]} className={`bp-opt${o.id === now[which] ? " on" : ""}`} onClick={() => pick(which, o.id)}>
                  <span className="col grow minw0">
                    <b>{o.label}</b>
                    <span className="tiny dim">{o.desc}</span>
                  </span>
                  {o.id === now[which] && <Stroke d={ICON.tick} size={13} width={2.4} />}
                </button>
              ))}
            </div>
          )}
        </span>
      ))}
    </div>
  );
}
