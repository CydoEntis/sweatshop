import { Fragment } from "react";
import type { Provider } from "../../shared/types";
import { AgentLogo, PROVIDERS, Stroke } from "../../shared/ui/Icons";
import { Skeleton } from "../../shared/ui/Skeleton";
import { optCmd, type Opt } from "./order";
import { ErrorNote } from "../../shared/ui/ErrorNote";

/** The skills a half-typed `/command` could mean: Sweatshop's own, then the agent's under their own heading. */
export function SkillsMenu({
  options,
  highlight,
  provider,
  listing,
  onPick,
}: {
  options: Opt[];
  highlight: number;
  provider: Provider;
  /** While the box holds just "/": the agent's skills still being asked for, or why they couldn't be. */
  listing?: { loading?: boolean; error?: string };
  onPick: (o: Opt) => void;
}) {
  const agentLabel = PROVIDERS[provider].label;
  return (
    <div className="pop-menu skills-menu" role="listbox" aria-label="Skills">
      {options.map((o, i) => (
        <Fragment key={`${o.kind}:${optCmd(o)}`}>
          {o.kind === "agent" && options[i - 1]?.kind !== "agent" && <span className="skills-head">{agentLabel} skills</span>}
          <SkillOpt opt={o} on={i === highlight} provider={provider} onPick={() => onPick(o)} />
        </Fragment>
      ))}
      {listing?.loading && (
        <>
          <span className="skills-note">Asking {agentLabel} for its skills…</span>
          <Skeleton rows={3} icon label={`Asking ${agentLabel} for its skills`} />
        </>
      )}
      {listing?.error && <ErrorNote className="skills-note" lead={`Couldn't list ${agentLabel}'s skills`} text={listing.error} />}
      <span className="hint">↑↓ choose · Tab completes · Enter uses · Esc closes</span>
    </div>
  );
}

function SkillOpt({ opt, on, provider, onPick }: { opt: Opt; on: boolean; provider: Provider; onPick: () => void }) {
  const desc = opt.kind === "sweat" ? opt.skill.desc : (opt.skill.desc ?? `${PROVIDERS[provider].label}'s own skill`);
  return (
    <div
      role="option"
      aria-selected={on}
      className={`skill-opt${on ? " on" : ""}`}
      ref={on ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
      onMouseDown={(e) => {
        e.preventDefault();
        onPick();
      }}
    >
      {opt.kind === "sweat" ? <Stroke d={opt.skill.icon} size={15} /> : <AgentLogo provider={provider} size={15} />}
      <span className="mono strong cmd">{optCmd(opt)}</span>
      <span className="dim small ellipsis grow">{desc}</span>
      {opt.kind === "sweat" && opt.skill.cost > 0 && <span className="mono heat-cost">+{opt.skill.cost}°</span>}
    </div>
  );
}
