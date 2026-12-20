import { useState } from "react";
import { RATING_NAMES, skillsOf, TAG_COLOR, type Bot, type BotJob, type BotSkills, type BotStatus } from "./bots";
import type { Project } from "../../shared/types";
import { compactNumber } from "../../shared/format";
import { BotPortrait } from "./BotPortrait";
import { AgentLogo, PROVIDERS } from "../../shared/ui/Icons";
import { ago, doing, groupInfo, groupOf, okShare, type Doing } from "./room";

const BARS_SHOWN = 8;
const PIPS = [1, 2, 3, 4, 5] as const;

const shareColor = (share: number) => (share >= 0.75 ? "#6FD6A8" : share >= 0.5 ? "#F5C542" : "#FF9F1C");

/** One bot up close: where it is, what it's good at, its record, and what the boss can do with it. */
export function BotDetail({
  bot,
  bots,
  projects,
  now,
  onEdit,
  onChat,
  onStatus,
  onForget,
  onOpenProject,
}: {
  bot: Bot;
  bots: Bot[];
  projects: Project[];
  now: number;
  onEdit: () => void;
  onChat: () => void;
  onStatus: (s: BotStatus) => void;
  onForget: () => void;
  onOpenProject: (projectId: string) => void;
}) {
  const fired = bot.status === "fired";
  const skills = skillsOf(bot);
  const recent = bot.record.recent ?? [];
  return (
    <div className={`room-detail scrolly${fired ? " fired" : ""}`}>
      <Hero bot={bot} projects={projects} onEdit={onEdit} />
      <RightNow now={doing(bot, projects, now, bots)} onOpenProject={onOpenProject} />
      <div className="room-two">
        <GoodAndBad skills={skills} />
        <Ratings skills={skills} />
      </div>
      <RecordStats bot={bot} recent={recent} />
      <span className="room-label">Recent work</span>
      <RecentWork recent={recent} now={now} />
      <div className="room-actions">{fired ? <FiredActions onRehire={() => onStatus("hire")} onForget={onForget} /> : <StaffActions bot={bot} onChat={onChat} onStatus={onStatus} onEdit={onEdit} />}</div>
    </div>
  );
}

function Hero({ bot, projects, onEdit }: { bot: Bot; projects: Project[]; onEdit: () => void }) {
  const fired = bot.status === "fired";
  const group = groupInfo(groupOf(bot, projects));
  return (
    <div className="room-hero">
      <button type="button" className="room-art" onClick={onEdit} title="Change their look or personality">
        <BotPortrait look={bot.look} raging={fired} size={132} />
        {fired && <span className="fired-stamp">FIRED</span>}
      </button>
      <span className="col gap6">
        <span className="row gap6">
          <span className="chip-soft">
            <span className="dot" style={{ background: group?.dot }} /> {group?.label}
          </span>
          <span className="chip-soft strong" style={{ color: TAG_COLOR[bot.tag] }}>
            {bot.tag}
          </span>
          <span className="chip-soft">
            <AgentLogo provider={bot.provider} size={11} /> {PROVIDERS[bot.provider].label}
          </span>
        </span>
        <span className="disp it room-name">{bot.name}</span>
        <span className="dim">{bot.line}</span>
      </span>
    </div>
  );
}

function RightNow({ now, onOpenProject }: { now: Doing; onOpenProject: (projectId: string) => void }) {
  const { project } = now;
  return (
    <div className="room-card">
      <span className="room-label">Right now</span>
      <span className="row gap8">
        <span className="col gap2 grow">
          <span className="strong">{now.head}</span>
          <span className="small dim">{now.sub}</span>
        </span>
        {project && (
          <button type="button" className="btn-quiet small-btn" onClick={() => onOpenProject(project.id)}>
            Go to {project.name}
          </button>
        )}
      </span>
    </div>
  );
}

function Chips({ items, className }: { items: string[]; className: string }) {
  return (
    <span className="room-chips">
      {items.map((g) => (
        <span key={g} className={className}>
          {g}
        </span>
      ))}
    </span>
  );
}

function GoodAndBad({ skills }: { skills: BotSkills }) {
  return (
    <div className="room-card">
      <span className="room-label">Good at</span>
      <Chips items={skills.good} className="chip-good" />
      <span className="room-label">Keep away from</span>
      <Chips items={skills.bad} className="chip-bad" />
    </div>
  );
}

function Ratings({ skills }: { skills: BotSkills }) {
  return (
    <div className="room-card">
      <span className="room-label">Ratings</span>
      {RATING_NAMES.map((name, i) => {
        const rating = skills.ratings[i] ?? 0;
        return (
          <span key={name} className="room-rating" aria-label={`${name} ${skills.ratings[i]} of 5`}>
            <span className="small">{name}</span>
            <span className="pips">
              {PIPS.map((n) => (
                <span key={n} className={n <= rating ? (name === "Chaos" ? "on bad" : "on") : ""} />
              ))}
            </span>
          </span>
        );
      })}
    </div>
  );
}

function Figure({ value, label, className = "mono", color }: { value: string | number; label: string; className?: string; color?: string }) {
  return (
    <span className="col">
      <b className={className} style={color ? { color } : undefined}>
        {value}
      </b>
      <span className="tiny dim2">{label}</span>
    </span>
  );
}

function RecordStats({ bot, recent }: { bot: Bot; recent: BotJob[] }) {
  const share = okShare(recent);
  return (
    <div className="room-card room-stats">
      <Figure value={bot.record.orders} label="orders done" />
      <Figure value={compactNumber(bot.record.tokens)} label="tokens burned" />
      <Figure value={share == null ? "–" : `${Math.round(share * 100)}%`} label="jobs done right" color={share == null ? undefined : shareColor(share)} />
      <Figure value={bot.record.fired} label="times fired" className={`mono${bot.record.fired ? " bad" : ""}`} />
      <span className="grow" />
      <span className="room-bars" aria-label="Last jobs">
        {recent
          .slice(0, BARS_SHOWN)
          .reverse()
          .map((j, i) => (
            <span key={i} className={j.ok ? "ok" : "bad"} title={`${j.title}${j.ok ? "" : " (failed)"}`} />
          ))}
      </span>
    </div>
  );
}

function RecentWork({ recent, now }: { recent: BotJob[]; now: number }) {
  if (recent.length === 0) return <p className="small dim2">Nothing yet. Chat with them or put them on a Bot team.</p>;
  return (
    <ul className="room-work">
      {recent.map((j, i) => (
        <li key={i}>
          <span className={`room-mark ${j.ok ? "ok" : "bad"}`}>{j.ok ? "✓" : "✗"}</span>
          <span className="grow ellipsis">{j.title}</span>
          <span className="mono small dim2">{j.where}</span>
          <span className="small dim2">{ago(j.at, now)}</span>
        </li>
      ))}
    </ul>
  );
}

function FiredActions({ onRehire, onForget }: { onRehire: () => void; onForget: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <>
      <button type="button" className="btn-cream" onClick={onRehire}>
        Rehire
      </button>
      <span className="grow" />
      <button type="button" className="btn-danger-soft" onClick={() => (armed ? onForget() : setArmed(true))} onBlur={() => setArmed(false)}>
        {armed ? "Sure? Gone forever" : "Fire for good"}
      </button>
    </>
  );
}

function StaffActions({ bot, onChat, onStatus, onEdit }: { bot: Bot; onChat: () => void; onStatus: (s: BotStatus) => void; onEdit: () => void }) {
  const benched = bot.status === "bench";
  return (
    <>
      <button type="button" className="btn-cream" onClick={onChat}>
        Chat
      </button>
      <button type="button" className="btn-quiet" onClick={() => onStatus(benched ? "hire" : "bench")}>
        {benched ? "Take off the bench" : "Put on the bench"}
      </button>
      <button type="button" className="btn-quiet" onClick={onEdit}>
        Edit
      </button>
      <span className="grow" />
      <button type="button" className="btn-danger-soft" onClick={() => onStatus("fired")}>
        Fire
      </button>
    </>
  );
}
