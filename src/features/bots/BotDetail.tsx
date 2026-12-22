import { useEffect, useRef, useState } from "react";
import type { Bot, BotJob, BotStatus } from "./bots";
import type { Project } from "../../shared/types";
import { compactNumber } from "../../shared/format";
import { BotPortrait } from "./BotPortrait";
import { BotProps } from "./BotProps";
import { InstructionsEditor } from "./InstructionsEditor";
import { ago, doing, groupInfo, groupOf, okShare, type Doing } from "./room";

const BARS_SHOWN = 8;
const SAVE_AFTER_MS = 500;

const shareColor = (share: number) => (share >= 0.75 ? "#6FD6A8" : share >= 0.5 ? "#F5C542" : "#FF9F1C");

/** One bot up close: where it is, what it's good at, its record, and what the boss can do with it. */
export function BotDetail({
  bot,
  bots,
  projects,
  now,
  onEdit,
  onSave,
  onToast,
  onChat,
  onStatus,
  onForget,
  onOpenProject,
}: {
  bot: Bot;
  bots: Bot[];
  projects: Project[];
  now: number;
  onEdit: (bot: Bot) => void;
  onSave: (bot: Bot) => void;
  onToast: (text: string) => void;
  onChat: () => void;
  onStatus: (s: BotStatus) => void;
  onForget: () => void;
  onOpenProject: (projectId: string) => void;
}) {
  const fired = bot.status === "fired";
  const recent = bot.record.recent ?? [];
  const [text, setText] = useState(bot.instructions);
  const save = (patch: Partial<Bot>) => onSave({ ...bot, instructions: text, ...patch });
  useSavedAsYouType(bot, text, onSave);
  const edit = () => onEdit({ ...bot, instructions: text });
  return (
    <div className={`room-detail${fired ? " fired" : ""}`}>
      <div className="room-scroll scrolly">
      <Hero
        bot={bot}
        projects={projects}
        onEdit={edit}
        onProps={(patch) => {
          save(patch);
          onToast(`Saved. ${bot.name} uses it from the next order.`);
        }}
      />
      <RightNow now={doing(bot, projects, now, bots)} onOpenProject={onOpenProject} />
      <div className="room-card room-ins">
        <InstructionsEditor value={text} onChange={setText} note="saves as you type" />
      </div>
      <RecordStats bot={bot} recent={recent} />
      <span className="room-label">Recent work</span>
      <RecentWork recent={recent} now={now} />
      </div>
      <div className="room-actions">{fired ? <FiredActions onRehire={() => onStatus("hire")} onForget={onForget} /> : <StaffActions bot={bot} onChat={onChat} onStatus={onStatus} onEdit={edit} />}</div>
    </div>
  );
}

function Hero({ bot, projects, onEdit, onProps }: { bot: Bot; projects: Project[]; onEdit: () => void; onProps: (patch: Partial<Bot>) => void }) {
  const fired = bot.status === "fired";
  const group = groupInfo(groupOf(bot, projects));
  return (
    <div className="room-hero">
      <button type="button" className="room-art" onClick={onEdit} title="Change their look or lines">
        <BotPortrait look={bot.look} raging={fired} size={132} />
        {fired && <span className="fired-stamp">FIRED</span>}
      </button>
      <span className="col gap6">
        <span className="row gap6">
          <span className="chip-soft">
            <span className="dot" style={{ background: group?.dot }} /> {group?.label}
          </span>
        </span>
        <span className="disp it room-name">{bot.name}</span>
        <span className="dim">{bot.line}</span>
        <BotProps bot={bot} onChange={onProps} />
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

/** The instructions are kept a moment after the last keystroke, and when the profile closes. */
function useSavedAsYouType(bot: Bot, text: string, onSave: (bot: Bot) => void) {
  const latest = useRef({ bot, text, onSave });
  latest.current = { bot, text, onSave };
  useEffect(() => {
    if (text === bot.instructions) return;
    const timer = setTimeout(() => onSave({ ...bot, instructions: text }), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [bot, text, onSave]);
  useEffect(
    () => () => {
      const { bot: b, text: t, onSave: save } = latest.current;
      if (t !== b.instructions) save({ ...b, instructions: t });
    },
    [],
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
