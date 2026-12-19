import { useState } from "react";
import { TAG_COLOR, type Bot } from "../lib/bots";
import { MAX_TEAM, type Team } from "../lib/team";
import { BotPortrait } from "./BotPortrait";
import { Modal } from "./Dialogs";

/** Who runs a project: the standard crew (a foreman and its own helpers) or a PM bot with a team. */
export function CrewDialog({ bots, current, started, onApply, onClose }: { bots: Bot[]; current?: Team; started: boolean; onApply: (team: Team | undefined) => void; onClose: () => void }) {
  const hireable = bots.filter((b) => b.status !== "fired").sort((a, b) => Number(b.status === "bench") - Number(a.status === "bench"));
  const [mode, setMode] = useState<"standard" | "team">(current ? "team" : "standard");
  const [pm, setPm] = useState(current?.pm ?? hireable[0]?.id ?? "");
  const [team, setTeam] = useState<string[]>(current?.bots ?? hireable.filter((b) => b.status === "bench").map((b) => b.id).slice(0, MAX_TEAM));
  const members = team.filter((id) => id !== pm);
  const ready = mode === "standard" || (Boolean(pm) && members.length > 0);
  const toggle = (id: string) => setTeam(team.includes(id) ? team.filter((x) => x !== id) : members.length < MAX_TEAM ? [...team, id] : team);

  return (
    <Modal label="Crew" width={720} onClose={onClose}>
      <div className="hall-head">
        <span className="disp it hall-title">Who runs this project?</span>
        <span className="grow" />
        <button type="button" className="close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="seg seg-wide crew-seg" role="radiogroup" aria-label="Crew">
        <button type="button" role="radio" aria-checked={mode === "standard"} className={mode === "standard" ? "on" : ""} onClick={() => setMode("standard")}>
          Standard crew
        </button>
        <button type="button" role="radio" aria-checked={mode === "team"} className={mode === "team" ? "on" : ""} disabled={hireable.length < 2} onClick={() => setMode("team")}>
          Bot team
        </button>
      </div>
      {mode === "standard" ? (
        <p className="small dim">A foreman takes your orders and hires its own nameless helpers inside one agent. The cheapest way to work.</p>
      ) : (
        <div className="col gap12">
          <p className="small dim">
            The PM takes your orders and hands tasks to the team. Every bot is its own agent run, so a PM with 4 bots uses about five times what one foreman does. Up to {MAX_TEAM} bots, 3 rounds per order.
          </p>
          <div className="col gap6">
            <span className="tiny strong dim">PM</span>
            <div className="crew-grid">
              {hireable.map((b) => (
                <CrewPick key={b.id} bot={b} on={pm === b.id} role="radio" onClick={() => setPm(b.id)} />
              ))}
            </div>
          </div>
          <div className="col gap6">
            <span className="tiny strong dim">
              Team · {members.length} of {MAX_TEAM}
            </span>
            <div className="crew-grid">
              {hireable
                .filter((b) => b.id !== pm)
                .map((b) => (
                  <CrewPick key={b.id} bot={b} on={members.includes(b.id)} role="checkbox" onClick={() => toggle(b.id)} />
                ))}
            </div>
          </div>
        </div>
      )}
      <div className="builder-foot">
        {started && <span className="tiny dim2">The new crew gets a recap of this chat with your next order.</span>}
        <span className="grow" />
        <button type="button" className="link" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-cream" disabled={!ready} onClick={() => onApply(mode === "team" ? { pm, bots: members } : undefined)}>
          {mode === "team" ? "Put the team on it" : "Use the standard crew"}
        </button>
      </div>
    </Modal>
  );
}

function CrewPick({ bot, on, role, onClick }: { bot: Bot; on: boolean; role: "radio" | "checkbox"; onClick: () => void }) {
  return (
    <button type="button" role={role} aria-checked={on} className={`crew-pick${on ? " on" : ""}`} onClick={onClick}>
      <BotPortrait look={bot.look} size={36} round />
      <span className="col gap2 minw0">
        <span className="strong ellipsis">{bot.name}</span>
        <span className="tiny" style={{ color: TAG_COLOR[bot.tag] }}>
          {bot.tag}
          {bot.status === "bench" ? " · bench" : ""}
        </span>
      </span>
    </button>
  );
}
