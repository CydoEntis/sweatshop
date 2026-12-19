import { useEffect, useRef, useState, type ReactNode } from "react";
import { STATUS_COLOR, STATUS_WORD, wasted, wasteReason } from "../lib/crew";
import { compactNumber, dollars } from "../lib/format";
import { projectTokens } from "../lib/crew";
import { LEVELS } from "../lib/rage";
import { SKILLS } from "../lib/skills";
import type { Stats } from "../lib/storage";
import type { Helper, PermissionMode, Project, Settings } from "../lib/types";
import { PROVIDERS, Stroke } from "./Icons";
import { helperTag } from "../lib/names";

export function Modal({ label, width, tone, onClose, children }: { label: string; width: number; tone?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("button, input, select")?.focus();
  }, []);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={label} className="modal scrolly" style={{ width, borderColor: tone }}>
        {children}
      </div>
    </div>
  );
}

export function Confirm({
  title,
  text,
  color,
  keep,
  go,
  onClose,
  onGo,
}: {
  title: string;
  text: string;
  color: string;
  keep: string;
  go: string;
  onClose: () => void;
  onGo: () => void;
}) {
  return (
    <Modal label={title} width={500} tone={`${color}88`} onClose={onClose}>
      <h2 className="disp modal-title" style={{ color }}>
        {title}
      </h2>
      <p className="modal-text">{text}</p>
      <div className="modal-actions">
        <button type="button" className="btn-quiet" onClick={onClose}>
          {keep}
        </button>
        <button type="button" className="btn-danger" style={{ background: color }} onClick={onGo}>
          {go}
        </button>
      </div>
    </Modal>
  );
}

const PERMISSIONS: { id: PermissionMode; name: string; desc: string; color: string }[] = [
  { id: "acceptEdits", name: "Edit files, ask before anything risky", desc: "The foreman and crew change files in the project. Claude Code asks before other risky commands; Codex stays inside the project folder.", color: "#F5EFE6" },
  { id: "plan", name: "Read only", desc: "Nobody changes anything. Good for questions and plans.", color: "#F5EFE6" },
  { id: "bypassPermissions", name: "Skip all permission checks", desc: "Dangerous. The foreman and crew run any command and change any file on this machine without asking.", color: "#FF6B57" },
];

export function SettingsDialog({ settings, onChange, onReset, onClose }: { settings: Settings; onChange: (s: Settings) => void; onReset: () => void; onClose: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <Modal label="Settings" width={560} onClose={onClose}>
      <div className="row-between">
        <h2 className="disp modal-title">Settings</h2>
        <button type="button" className="close bordered" aria-label="Close settings" onClick={onClose}>
          ×
        </button>
      </div>
      <p className="dim small">
        Sweatshop runs your own Claude Code and Codex programs with your own logins. It keeps no API keys. Models and reasoning are picked per floor, from the chip in the message box.
      </p>
      <fieldset className="perm-set">
        <legend className="strong">Permissions (foreman and crew)</legend>
        {PERMISSIONS.map((o) => (
          <label key={o.id} className={`perm${settings.permissionMode === o.id ? " on" : ""}${o.id === "bypassPermissions" ? " danger" : ""}`}>
            <input type="radio" name="perm" checked={settings.permissionMode === o.id} onChange={() => onChange({ ...settings, permissionMode: o.id })} />
            <span className="col gap2">
              <span className="strong" style={{ color: o.color }}>
                {o.name}
              </span>
              <span className="small dim2">{o.desc}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={settings.sound} onChange={() => onChange({ ...settings, sound: !settings.sound })} />
        Sound effects (clock-ins, stamps, shut up, boiling point)
      </label>
      <div className="row-between">
        <button type="button" className="link warn-link" onClick={() => (armed ? (onReset(), onClose()) : setArmed(true))}>
          {armed ? "Click again: forget every floor, score and setting" : "Reset to first launch"}
        </button>
        <button type="button" className="btn-light" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

const HOW = [
  { title: "Open a project", text: "Hit + in the sidebar. Pick a folder (or No project), a foreman (Claude Code or Codex) and a branch above the message box.", color: "#F5C542" },
  { title: "Yell at the foreman", text: "The foreman is the only agent you talk to. Caps, !!!, stretched letters and typing fast heat the floor. Heat sets the rage level, and the level decides the lines Sweatshop adds to your order.", color: "#FF9F1C" },
  { title: "Watch the crew", text: "The foreman hires helper agents and they work in parallel. Watch them above the message box, on the Floor, or click one to read its whole session. Nobody can force a foreman to hire: /swarm asks.", color: "#FF5A1F" },
  { title: "Manage", text: "Esc shuts everyone up. Pink-slip finished helpers. Fire the foreman and the next one gets a handover note. /review, /warning, /scrap and /cleanhouse do the rest.", color: "#FF1F3D" },
];

export function HowDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<"basics" | "skills" | "scale">("basics");
  return (
    <Modal label="How the floor works" width={760} onClose={onClose}>
      <div className="row gap12">
        <h2 className="disp modal-title grow">How the floor works</h2>
        <div role="tablist" className="tabs">
          {(
            [
              ["basics", "Basics"],
              ["skills", "Skills"],
              ["scale", "Rage scale"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="tab" type="button" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === "basics" && (
        <div className="col gap14">
          <p className="lead">
            You're the boss. <b style={{ color: "#FF9F1C" }}>You yell at the foreman. The foreman hires the crew.</b>
          </p>
          {HOW.map((h, i) => (
            <div key={h.title} className="how-step">
              <span className="disp how-n" style={{ background: h.color }}>
                {i + 1}
              </span>
              <div className="col gap2">
                <span className="strong">{h.title}</span>
                <span className="small dim2">{h.text}</span>
              </div>
            </div>
          ))}
          <p className="small dim">The agents are real and answer in their normal tone, however hard you yell. The jokes are Sweatshop's.</p>
        </div>
      )}
      {tab === "skills" && (
        <div className="col gap4">
          {SKILLS.map((s) => (
            <div key={s.id} className="skill-row">
              <Stroke d={s.icon} size={16} />
              <span className="strong">{s.name}</span>
              <span className="mono cmd-yellow">{s.cmd}</span>
              <span className="dim2">{s.desc}</span>
              <span className="mono heat-cost">+{s.cost}°</span>
            </div>
          ))}
          <p className="small dim">Swarm, Max swarm, Mega cook, Let it cook and Overtime stick to your next order. The rest happen straight away.</p>
        </div>
      )}
      {tab === "scale" && (
        <div className="col gap4">
          {LEVELS.map((l, i) => (
            <div key={l.name} className="scale-row">
              <span className="disp" style={{ color: l.color }}>
                {l.name}
              </span>
              <span className="mono dim">{[0, 25, 50, 75][i]}+ heat</span>
              <span className="dim2">+{l.points} points an order</span>
            </div>
          ))}
          <p className="small dim">Heat cools about 2 a second once you stop typing. Hit 100 and the floor boils over: +5,000.</p>
        </div>
      )}
      <div className="modal-actions">
        <button type="button" className="btn-light" onClick={onClose}>
          Got it
        </button>
      </div>
    </Modal>
  );
}

type Row = { h: Helper; project: Project; shift: number; scrapped: boolean };

export function TokensDialog({ projects, stats, onOpenHelper, onClose }: { projects: Project[]; stats: Stats; onOpenHelper: (projectId: string, helperId: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"projects" | "employees">("projects");
  const started = projects.filter((p) => !p.fresh);
  const rows: Row[] = started.flatMap((p) =>
    p.messages.flatMap((m) => (m.kind === "reply" ? m.crew.map((h) => ({ h, project: p, shift: m.shift, scrapped: Boolean(m.scrapped) })) : [])),
  );
  const total = started.reduce((s, p) => s + projectTokens(p).total, 0);
  const lost = started.reduce((s, p) => s + projectTokens(p).wasted, 0);
  const cost = started.reduce((s, p) => s + p.costUsd, 0);
  const parts = (["failed", "shut up", "scrapped"] as const).map((why, i) => {
    const v = rows.filter((r) => wasteReason(r.h, r.scrapped) === why).reduce((s, r) => s + r.h.tokens, 0);
    return { why, v, color: ["#FF3D3D", "#BFD8FF", "#FF9F1C"][i] ?? "#FF3D3D" };
  });
  const pct = (v: number, of: number) => (of ? `${Math.round((v / of) * 100)}%` : "0%");
  const top = Math.max(1, ...started.map((p) => projectTokens(p).total));

  return (
    <Modal label="Tokens" width={880} onClose={onClose}>
      <div className="row gap12">
        <h2 className="disp modal-title grow">Tokens</h2>
        <div role="tablist" className="tabs">
          {(["projects", "employees"] as const).map((t) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t === "projects" ? "Projects" : "Employees"}
            </button>
          ))}
        </div>
        <button type="button" className="close bordered" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="stat-grid">
        <div className="stat">
          <span className="dim small">Total tokens</span>
          <span className="mono big">{compactNumber(total)}</span>
          {cost > 0 && <span className="mono tiny dim">{dollars(cost)} on Claude Code</span>}
        </div>
        <div className="stat bad">
          <span className="small">Wasted</span>
          <span className="mono big">
            {compactNumber(lost)} <span className="small">{pct(lost, total)}</span>
          </span>
        </div>
        <div className="stat">
          <span className="dim small">Helpers hired</span>
          <span className="mono big">{rows.length}</span>
        </div>
        <div className="stat">
          <span className="dim small">Pink slips</span>
          <span className="mono big">{stats.slips}</span>
        </div>
        <div className="stat">
          <span className="dim small">Foremen fired</span>
          <span className="mono big">{started.reduce((s, p) => s + p.fired.length, 0)}</span>
        </div>
      </div>
      <div className="col gap6">
        <span className="strong small">Where the waste went</span>
        <div className="waste-bar">
          {parts.map((p) => (
            <span key={p.why} style={{ width: pct(p.v, lost || 1), background: p.color }} />
          ))}
        </div>
        <div className="row gap16 wrap small">
          {parts.map((p) => (
            <span key={p.why} className="row gap6 dim2">
              <span className="swatch" style={{ background: p.color }} />
              {p.why === "failed" ? "Failed helpers" : p.why === "shut up" ? "Shut up mid-work" : "Scrapped shifts"}
              <span className="mono dim">
                {compactNumber(p.v)} · {pct(p.v, lost)}
              </span>
            </span>
          ))}
        </div>
      </div>
      {tab === "projects" && (
        <div className="scrolly table">
          <div className="trow thead proj-cols">
            <span>Project</span>
            <span>Foreman</span>
            <span>Shifts</span>
            <span>Helpers</span>
            <span>Fired</span>
            <span>Tokens (red = wasted)</span>
            <span className="right">Wasted</span>
          </div>
          {started.map((p) => {
            const t = projectTokens(p);
            const helpers = rows.filter((r) => r.project.id === p.id).length;
            return (
              <div key={p.id} className="trow proj-cols">
                <span className="strong ellipsis">{p.name}</span>
                <span className="dim2 ellipsis">
                  {p.foreman?.badge ?? "–"} <span className="dim">{PROVIDERS[p.provider].label}</span>
                </span>
                <span className="mono">{p.messages.filter((m) => m.kind === "reply" && !m.handover).length}</span>
                <span className="mono">{helpers}</span>
                <span className="mono">{p.fired.length}</span>
                <span className="row gap8">
                  <span className="tok-track">
                    <span style={{ width: `${(t.total / top) * 100}%` }}>
                      <span style={{ width: pct(t.wasted, t.total) }} />
                    </span>
                  </span>
                  <span className="mono small w52 right">{compactNumber(t.total)}</span>
                </span>
                <span className="mono right" style={{ color: t.total && t.wasted / t.total > 0.25 ? "#FF6B57" : "#B3A899" }}>
                  {compactNumber(t.wasted)} · {pct(t.wasted, t.total)}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {tab === "employees" && (
        <>
          <div className="scrolly table tall">
            <div className="trow thead emp-cols">
              <span>Helper</span>
              <span>Project</span>
              <span>Task</span>
              <span>Status</span>
              <span className="right">Tokens</span>
              <span className="right">Wasted</span>
              <span>Why</span>
            </div>
            {[...rows]
              .sort((a, b) => wasted(b.h, b.scrapped) - wasted(a.h, a.scrapped) || b.h.tokens - a.h.tokens)
              .map((r) => (
                <button key={`${r.project.id}:${r.h.id}`} type="button" className="trow emp-cols" onClick={() => onOpenHelper(r.project.id, r.h.id)}>
                  <span className="dim">{helperTag(r.h.badge)}</span>
                  <span className="ellipsis">
                    {r.project.name} <span className="dim">shift {r.shift}</span>
                  </span>
                  <span className="ellipsis dim2">{r.h.task}</span>
                  <span className="mono tiny" style={{ color: STATUS_COLOR[r.h.status] }}>
                    {STATUS_WORD[r.h.status]}
                  </span>
                  <span className="mono right">{compactNumber(r.h.tokens)}</span>
                  <span className="mono right" style={{ color: wasted(r.h, r.scrapped) ? "#FF6B57" : "#857B6F" }}>
                    {compactNumber(wasted(r.h, r.scrapped))}
                  </span>
                  <span className="small dim2">{wasteReason(r.h, r.scrapped) ?? ""}</span>
                </button>
              ))}
          </div>
          <span className="small dim">Sorted by most wasted. Click a helper to read its session.</span>
        </>
      )}
    </Modal>
  );
}
