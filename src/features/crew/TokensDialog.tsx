import { useState, type ReactNode } from "react";
import { compactNumber, dollars } from "../../shared/format";
import type { Stats } from "../../shared/storage";
import type { Helper, Project } from "../../shared/types";
import { Modal } from "../../shared/ui/Dialogs";
import { PROVIDERS } from "../../shared/ui/Icons";
import { projectTokens, STATUS_COLOR, statusWord, wasted, wasteReason } from "./crew";
import { helperTag } from "./names";

type Row = { h: Helper; project: Project; shift: number; scrapped: boolean };
type Tab = "projects" | "employees";

const TABS: { id: Tab; label: string }[] = [
  { id: "projects", label: "Projects" },
  { id: "employees", label: "Employees" },
];

const WASTE_KINDS = [
  { why: "failed", label: "Failed employees", color: "#FF3D3D" },
  { why: "shut up", label: "Shut up mid-work", color: "#BFD8FF" },
  { why: "scrapped", label: "Scrapped shifts", color: "#FF9F1C" },
] as const;

/** A project wasting more than this share of its tokens shows its waste in red. */
const HIGH_WASTE = 0.25;

const sumOf = <T,>(list: readonly T[], value: (item: T) => number) => list.reduce((n, item) => n + value(item), 0);
const pct = (v: number, of: number) => (of ? `${Math.round((v / of) * 100)}%` : "0%");

/** Every helper hired on these projects, with the shift that hired them. */
const helperRows = (projects: Project[]): Row[] =>
  projects.flatMap((p) => p.messages.flatMap((m) => (m.kind === "reply" ? m.crew.map((h) => ({ h, project: p, shift: m.shift, scrapped: Boolean(m.scrapped) })) : [])));

export function TokensDialog({ projects, stats, onOpenHelper, onClose }: { projects: Project[]; stats: Stats; onOpenHelper: (projectId: string, helperId: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("projects");
  const started = projects.filter((p) => !p.fresh);
  const rows = helperRows(started);
  const total = sumOf(started, (p) => projectTokens(p).total);
  const lost = sumOf(started, (p) => projectTokens(p).wasted);

  return (
    <Modal label="Tokens" width={880} onClose={onClose}>
      <div className="row gap12">
        <h2 className="disp modal-title grow">Tokens</h2>
        <div role="tablist" className="tabs">
          {TABS.map((t) => (
            <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <button type="button" className="close bordered" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="stat-grid">
        <Stat label="Total tokens" value={compactNumber(total)}>
          <Cost usd={sumOf(started, (p) => p.costUsd)} />
        </Stat>
        <Stat
          label="Wasted"
          bad
          value={
            <>
              {compactNumber(lost)} <span className="small">{pct(lost, total)}</span>
            </>
          }
        />
        <Stat label="Employees hired" value={rows.length} />
        <Stat label="Pink slips" value={stats.slips} />
        <Stat label="Foremen fired" value={sumOf(started, (p) => p.fired.length)} />
      </div>
      <WasteBreakdown rows={rows} lost={lost} />
      {tab === "projects" && <ProjectsTable projects={started} rows={rows} />}
      {tab === "employees" && <EmployeesTable rows={rows} onOpenHelper={onOpenHelper} />}
    </Modal>
  );
}

function Stat({ label, value, bad = false, children }: { label: string; value: ReactNode; bad?: boolean; children?: ReactNode }) {
  return (
    <div className={bad ? "stat bad" : "stat"}>
      <span className={bad ? "small" : "dim small"}>{label}</span>
      <span className="mono big">{value}</span>
      {children}
    </div>
  );
}

function Cost({ usd }: { usd: number }) {
  return usd > 0 ? <span className="mono tiny dim">{dollars(usd)} on Claude Code</span> : null;
}

function WasteBreakdown({ rows, lost }: { rows: Row[]; lost: number }) {
  const parts = WASTE_KINDS.map((kind) => ({ ...kind, v: sumOf(rows.filter((r) => wasteReason(r.h, r.scrapped) === kind.why), (r) => r.h.tokens) }));
  return (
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
            {p.label}
            <span className="mono dim">
              {compactNumber(p.v)} · {pct(p.v, lost)}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

function ProjectsTable({ projects, rows }: { projects: Project[]; rows: Row[] }) {
  const top = Math.max(1, ...projects.map((p) => projectTokens(p).total));
  return (
    <div className="scrolly table">
      <div className="trow thead proj-cols">
        <span>Project</span>
        <span>Foreman</span>
        <span>Shifts</span>
        <span>Employees</span>
        <span>Fired</span>
        <span>Tokens (red = wasted)</span>
        <span className="right">Wasted</span>
      </div>
      {projects.map((p) => {
        const t = projectTokens(p);
        return (
          <div key={p.id} className="trow proj-cols">
            <span className="strong ellipsis">{p.name}</span>
            <span className="dim2 ellipsis">
              {p.bot || p.team ? (p.foreman?.badge ?? "–") : "Foreman"} <span className="dim">{PROVIDERS[p.provider].label}</span>
            </span>
            <span className="mono">{p.messages.filter((m) => m.kind === "reply" && !m.handover && !m.asideOf).length}</span>
            <span className="mono">{rows.filter((r) => r.project.id === p.id).length}</span>
            <span className="mono">{p.fired.length}</span>
            <span className="row gap8">
              <span className="tok-track">
                <span style={{ width: `${(t.total / top) * 100}%` }}>
                  <span style={{ width: pct(t.wasted, t.total) }} />
                </span>
              </span>
              <span className="mono small w52 right">{compactNumber(t.total)}</span>
            </span>
            <span className="mono right" style={{ color: t.total && t.wasted / t.total > HIGH_WASTE ? "#FF6B57" : "#B3A899" }}>
              {compactNumber(t.wasted)} · {pct(t.wasted, t.total)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function EmployeesTable({ rows, onOpenHelper }: { rows: Row[]; onOpenHelper: (projectId: string, helperId: string) => void }) {
  const byWaste = [...rows].sort((a, b) => wasted(b.h, b.scrapped) - wasted(a.h, a.scrapped) || b.h.tokens - a.h.tokens);
  return (
    <>
      <div className="scrolly table tall">
        <div className="trow thead emp-cols">
          <span>Employee</span>
          <span>Project</span>
          <span>Task</span>
          <span>Status</span>
          <span className="right">Tokens</span>
          <span className="right">Wasted</span>
          <span>Why</span>
        </div>
        {byWaste.map((r) => {
          const lost = wasted(r.h, r.scrapped);
          return (
            <button key={`${r.project.id}:${r.h.id}`} type="button" className="trow emp-cols" onClick={() => onOpenHelper(r.project.id, r.h.id)}>
              <span className="dim">{helperTag(r.h.badge)}</span>
              <span className="ellipsis">
                {r.project.name} <span className="dim">shift {r.shift}</span>
              </span>
              <span className="ellipsis dim2">{r.h.task}</span>
              <span className="mono tiny" style={{ color: STATUS_COLOR[r.h.status] }}>
                {statusWord(r.h)}
              </span>
              <span className="mono right">{compactNumber(r.h.tokens)}</span>
              <span className="mono right" style={{ color: lost ? "#FF6B57" : "#857B6F" }}>
                {compactNumber(lost)}
              </span>
              <span className="small dim2">{wasteReason(r.h, r.scrapped) ?? ""}</span>
            </button>
          );
        })}
      </div>
      <span className="small dim">Sorted by most wasted. Click an employee to read its session.</span>
    </>
  );
}
