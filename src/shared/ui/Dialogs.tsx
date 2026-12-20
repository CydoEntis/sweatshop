import { useEffect, useRef, useState, type ReactNode } from "react";
import { STATUS_COLOR, STATUS_WORD, wasted, wasteReason } from "../../features/crew/crew";
import { compactNumber, dollars } from "../format";
import { projectTokens } from "../../features/crew/crew";
import type { Stats } from "../storage";
import type { Helper, Project } from "../types";
import { PROVIDERS } from "./Icons";
import { helperTag } from "../../features/crew/names";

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
                  {p.bot || p.team ? (p.foreman?.badge ?? "–") : "Foreman"} <span className="dim">{PROVIDERS[p.provider].label}</span>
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
