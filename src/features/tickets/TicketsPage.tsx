import { useEffect, useMemo, useRef, useState } from "react";
import { openWeb, type TicketSource } from "../../shared/api";
import { folderColor, plural } from "../../shared/format";
import { reportError } from "../../shared/problems";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Age, Initials, Labels } from "../../shared/ui/PageBits";
import { Select } from "../../shared/ui/Select";
import { Skeleton } from "../../shared/ui/Skeleton";
import { Switch } from "../settings/controls";
import { TicketPage } from "./TicketPage";
import {
  GROUPS,
  groupTickets,
  keepTicket,
  PRIORITIES,
  PRIORITY_BARS,
  priorityOf,
  SOURCE_LETTER,
  SOURCE_NAMES,
  sortTickets,
  statusTone,
  TICKET_SORTS,
  ticketId,
  type Filters,
  type Group,
  type OnLine,
  type Priority,
  type Row,
  type StatusTone,
  type TicketSort,
} from "./tickets";
import type { Tickets } from "./useTickets";

export type TicketActions = {
  /** Opens the job on the floor. */
  onOpenJob: (dir: string) => void;
  /** Puts the ticket in a chat for the project in that folder, as the order to send. */
  onWork: (repo: string, t: Row) => void;
  /** Settings → Machines & accounts, to connect a tracker. */
  onConnect: () => void;
  onPaste: () => void;
  onCopied: (what: string) => void;
};

const STATUS_OPTIONS: { value: StatusTone | ""; name: string }[] = [
  { value: "", name: "Status: any" },
  { value: "todo", name: "Todo" },
  { value: "progress", name: "In progress" },
  { value: "review", name: "In review" },
  { value: "backlog", name: "Backlog" },
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const ticketLabel = (t: Row) => (t.source === "github" ? `#${t.key}` : t.key);

export function openTicket(t: Row) {
  if (t.url) openWeb(t.url).catch((e: unknown) => reportError("Couldn't open the ticket", e));
}

/** The repo's tickets from every tracker it can read, to pick and hand to the factory. Read only toward the tracker. */
export function TicketsPage({ tickets, filters, onFilters, now, act }: { tickets: Tickets; filters: Filters; onFilters: (f: Filters) => void; now: number; act: TicketActions }) {
  const [source, setSource] = useState<TicketSource | "all">("all");
  const [sort, setSort] = useState<TicketSort>("updated");
  const [up, setUp] = useState(false);
  const [group, setGroup] = useState<Group>("none");
  const [open, setOpen] = useState<string>();
  const [result, setResult] = useState<string>();
  const set = (patch: Partial<Filters>) => onFilters({ ...filters, ...patch });
  const { line, mine } = tickets;
  const from = source === "all" ? tickets.rows : tickets.rows.filter((t) => t.source === source);
  const shown = sortTickets(
    from.filter((t) => keepTicket(t, filters, line, mine)),
    sort,
    up,
  );
  const groups = groupTickets(shown, group);
  const flat = groups.flatMap((g) => g.rows);
  const labels = useMemo(() => [...new Set(tickets.rows.flatMap((t) => t.labels.map((l) => l.name)))].sort(), [tickets.rows]);
  const opened = flat.find((t) => ticketId(t) === open) ?? tickets.rows.find((t) => ticketId(t) === open);
  const batchIndex = (t: Row) => tickets.batch.findIndex((b) => ticketId(b) === ticketId(t));
  const repo = tickets.repo;
  const repoName = repo?.name ?? "";

  const send = async (list: Row[]) => {
    setResult(undefined);
    const done = await tickets.handIn(list);
    const bad = done.failed.map((f) => `${f.key}: ${f.error}`).join(" · ");
    setResult(done.failed.length ? `${plural(done.ok, "ticket")} handed in. Not taken: ${bad}` : `${plural(done.ok, "ticket")} handed in to ${repoName}.`);
  };

  if (!repo) {
    return (
      <div className="pg-host">
        <div className="pg">
          <div className="pg-main">
            <header className="pg-head">
              <h1 className="disp it">Tickets</h1>
            </header>
            <p className="pg-empty">Tickets go into a repo's factory. Set up a factory first, and its tickets show here.</p>
          </div>
        </div>
      </div>
    );
  }

  const bar = <BatchBar tickets={tickets} repoName={repoName} onSend={() => void send(tickets.batch)} onPaste={act.onPaste} />;
  if (opened) {
    const i = flat.findIndex((t) => ticketId(t) === open);
    return (
      <div className="pg-host">
        <TicketPage
          t={opened}
          repoName={repoName}
          place={i >= 0 ? { n: i + 1, of: flat.length } : undefined}
          onLine={line.get(ticketId(opened))}
          inBatch={batchIndex(opened) >= 0}
          handing={tickets.handing}
          result={result}
          onBack={() => setOpen(undefined)}
          onMove={(by) => {
            const next = flat[i + by];
            if (next) setOpen(ticketId(next));
          }}
          onSend={() => void send([opened])}
          onBatch={() => tickets.toggle(opened)}
          repo={repo.settings.path}
          act={act}
        />
        {bar}
      </div>
    );
  }

  return (
    <div className="pg-host">
      <div className="pg">
        <div className="pg-main">
          <header className="pg-head">
            <h1 className="disp it">Tickets</h1>
            <span className="pg-lead">Read only. Pick some, hand them to the factory.</span>
            <span className="grow" />
            <button type="button" className="pg-refresh" disabled={tickets.loading} onClick={tickets.refresh} title="Ask the trackers again">
              <Stroke d={ICON.retry} size={13} />
              {tickets.loading ? "Updating…" : "Updated"}
            </button>
            <Select
              label="Into"
              value={repo.settings.path}
              options={tickets.repos.map((r) => ({ value: r.settings.path, name: `Into ${r.name}`, extra: <i className="fx-dot" style={{ background: folderColor(r.name) }} /> }))}
              onChange={tickets.pickRepo}
            />
          </header>
          <div className="pg-tabs" role="tablist" aria-label="Source">
            <SourceTab on={source === "all"} name="All" count={tickets.rows.length} onClick={() => setSource("all")} />
            {tickets.sources.map((s) => {
              const l = tickets.loaded[s];
              return (
                <SourceTab
                  key={s}
                  on={source === s}
                  letter={SOURCE_LETTER[s]}
                  source={s}
                  name={SOURCE_NAMES[s]}
                  count={l?.error ? undefined : l?.rows.length}
                  off={Boolean(l?.error)}
                  onClick={() => setSource(s)}
                />
              );
            })}
            <span className="grow" />
            <Select label="Group" value={group} options={GROUPS.map((g) => ({ value: g.id, name: g.id === "none" ? "Group" : `Group: ${g.name}` }))} onChange={setGroup} />
            <Select label="Sort" value={sort} options={TICKET_SORTS.map((s) => ({ value: s.id, name: `Sort: ${s.name}` }))} onChange={setSort} />
            <button type="button" className="icon-btn" aria-label={up ? "Oldest first" : "Newest first"} onClick={() => setUp(!up)}>
              <Stroke d={up ? ICON.up : ICON.down} size={13} width={2.4} />
            </button>
          </div>
          <div className="pg-tools">
            <label className="pg-search">
              <Stroke d={ICON.search} size={13} />
              <input className="field" placeholder="Search id, title or label" value={filters.search} onChange={(e) => set({ search: e.target.value })} />
            </label>
            <span className="pg-switch">
              <Switch on={filters.view === "mine"} label="Assigned to me" onChange={() => set({ view: filters.view === "mine" ? "open" : "mine" })} />
              Assigned to me
            </span>
            <span className="pg-switch">
              <Switch on={filters.hideOnLine} label="Hide ones on the line" onChange={() => set({ hideOnLine: !filters.hideOnLine })} />
              Hide ones on the line
            </span>
            <Select label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={(status) => set({ status })} />
            <Select label="Label" value={filters.label} options={[{ value: "", name: "Label: any" }, ...labels.map((l) => ({ value: l, name: l }))]} onChange={(label) => set({ label })} />
            <Select
              label="Priority"
              value={filters.priority}
              options={[{ value: "" as Priority | "", name: "Priority: any" }, ...PRIORITIES.map((p) => ({ value: p, name: cap(p) }))]}
              onChange={(priority) => set({ priority })}
            />
          </div>

          {tickets.sources.map((s) => {
            const l = tickets.loaded[s];
            if (!l?.error)
              return l?.more ? (
                <p key={s} className="pg-note small dim">
                  {SOURCE_NAMES[s]} has more than 50 open. Showing the newest 50; search to narrow.
                </p>
              ) : null;
            return <SourceProblem key={s} source={s} error={l.error} onConnect={act.onConnect} />;
          })}
          {result && <p className="pg-note small">{result}</p>}

          <div className="pg-table scrolly" role="table" aria-label="Tickets">
            <div className="pg-row pg-th tk-cols" role="row">
              <span />
              <span>Id</span>
              <span>Title</span>
              <span className="tk-wide">Labels</span>
              <span>Status</span>
              <span>Priority</span>
              <span />
              <span>Age</span>
              <span />
            </div>
            {tickets.loading && tickets.rows.length === 0 ? (
              <Skeleton rows={7} label="Loading tickets" icon />
            ) : flat.length === 0 ? (
              <p className="pg-empty">
                {tickets.rows.length ? "Nothing matches. Clear the search or a filter." : tickets.sources.length ? "No open tickets." : "No tracker to read: connect GitHub, Linear or Plane."}
              </p>
            ) : (
              groups.map((g) => (
                <div key={g.id} className="col gap2" role="rowgroup">
                  {g.name && (
                    <span className="tk-group">
                      {g.name} <span className="dim">{g.rows.length}</span>
                    </span>
                  )}
                  {g.rows.map((t) => (
                    <TicketRow
                      key={ticketId(t)}
                      t={t}
                      now={now}
                      place={batchIndex(t)}
                      onLine={line.get(ticketId(t))}
                      onOpen={() => setOpen(ticketId(t))}
                      onBatch={() => tickets.toggle(t)}
                      onSend={() => void send([t])}
                      onWork={() => act.onWork(repo.settings.path, t)}
                      onOpenJob={act.onOpenJob}
                    />
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      {bar}
    </div>
  );
}

function SourceTab({ on, name, letter, source, count, off, onClick }: { on: boolean; name: string; letter?: string; source?: TicketSource; count?: number; off?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="tab" aria-selected={on} className={`pg-filter${on ? " on" : ""}`} onClick={onClick}>
      {letter && source && <SourceTile source={source} />}
      {name}
      <span className="pg-count">{off ? "off" : (count ?? "…")}</span>
    </button>
  );
}

export function SourceTile({ source }: { source: TicketSource }) {
  return (
    <span className={`tk-tile ${source}`} aria-hidden>
      {SOURCE_LETTER[source]}
    </span>
  );
}

function SourceProblem({ source, error, onConnect }: { source: TicketSource; error: string; onConnect: () => void }) {
  const noKey = /key|connect|sign in|not set up/i.test(error) && source !== "github";
  if (noKey) {
    return (
      <div className="pg-problem row gap8">
        <Stroke d={ICON.lock} size={13} />
        <span className="grow small">{SOURCE_NAMES[source]} isn't connected.</span>
        <button type="button" className="pg-btn" onClick={onConnect}>
          Connect
        </button>
      </div>
    );
  }
  return <ErrorNote className="small pg-problem" lead={`Couldn't list ${SOURCE_NAMES[source]} tickets`} text={error} />;
}

export function OnLineChip({ at, onOpen }: { at: OnLine; onOpen: (dir: string) => void }) {
  const [cls, say] = at.kind === "pr" ? ["pr", `PR #${at.pr}`] : at.kind === "waiting" ? ["waiting", "Waiting on you"] : ["moving", `In ${at.station}`];
  return (
    <button
      type="button"
      className={`tk-line ${cls}`}
      title="Open it on the floor"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(at.dir);
      }}
    >
      {say}
    </button>
  );
}

export function StatusPill({ status }: { status: string | null }) {
  return <span className={`tk-status ${statusTone(status)}`}>{status ?? "Open"}</span>;
}

export function PriorityMark({ t, word = true }: { t: Row; word?: boolean }) {
  const p = priorityOf(t);
  const bars = PRIORITY_BARS[p];
  return (
    <span className={`tk-prio ${p}`} title={`Priority: ${cap(p)}`}>
      <span className="tk-bars" aria-hidden>
        {[1, 2, 3, 4].map((n) => (
          <i key={n} className={n <= bars ? "on" : ""} />
        ))}
      </span>
      {word && <span className="tk-prio-word">{p === "none" ? "None" : cap(p)}</span>}
    </span>
  );
}

function TicketRow({
  t,
  now,
  place,
  onLine,
  onOpen,
  onBatch,
  onSend,
  onWork,
  onOpenJob,
}: {
  t: Row;
  now: number;
  place: number;
  onLine?: OnLine;
  onOpen: () => void;
  onBatch: () => void;
  onSend: () => void;
  onWork: () => void;
  onOpenJob: (dir: string) => void;
}) {
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };
  return (
    <div
      className={`pg-row tk-cols${place >= 0 ? " picked" : ""}`}
      role="row"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") onOpen();
        else if (e.key.toLowerCase() === "x" && !onLine) onBatch();
        else if (e.key.toLowerCase() === "f" && !onLine) onSend();
      }}
    >
      {onLine ? (
        <span className="tk-lock" title="Already on the line">
          <Stroke d={ICON.lock} size={12} />
        </span>
      ) : place >= 0 ? (
        <button type="button" className="tk-num" title="Take it out of the batch" aria-label={`Number ${place + 1} in the batch: take it out`} onClick={stop(onBatch)}>
          {place + 1}
        </button>
      ) : (
        <button type="button" className="tk-add" title="Add to the batch (X)" aria-label="Add to the batch" onClick={stop(onBatch)}>
          <Stroke d={ICON.plus} size={12} width={2.4} />
        </button>
      )}
      <span className="tk-id mono">
        <SourceTile source={t.source} />
        {ticketLabel(t)}
      </span>
      <span className="tk-title-line">
        <span className="tk-title ellipsis">{t.title}</span>
        {onLine && <OnLineChip at={onLine} onOpen={onOpenJob} />}
      </span>
      <span className="tk-wide">
        <Labels labels={t.labels} max={2} />
      </span>
      <StatusPill status={t.status} />
      <PriorityMark t={t} />
      <span>{t.assignees[0] ? <Initials name={t.assignees[0]} /> : null}</span>
      <Age at={t.updated} now={now} />
      <span className="pg-actions">
        <button type="button" className="icon-btn" title="Send to the factory now (F)" aria-label="Send to the factory now" disabled={Boolean(onLine)} onClick={stop(onSend)}>
          <Stroke d={ICON.factory} size={13} />
        </button>
        <button type="button" className="icon-btn" title="Work on it in a chat" aria-label="Work on it in a chat" onClick={stop(onWork)}>
          <Stroke d={ICON.chat} size={13} />
        </button>
      </span>
    </div>
  );
}

/** The tickets picked so far, in the order the factory will take them. */
function BatchBar({ tickets, repoName, onSend, onPaste }: { tickets: Tickets; repoName: string; onSend: () => void; onPaste: () => void }) {
  const n = tickets.batch.length;
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    area.current?.scrollTo({ left: area.current.scrollWidth });
  }, [n]);
  return (
    <footer className="tk-batch">
      <div className="tk-batch-list" ref={area}>
        {n === 0 ? (
          <span className="small dim">Press + on a ticket, or X, to add it. They're worked in the order you pick them.</span>
        ) : (
          <>
            {tickets.batch.map((t, i) => (
              <button key={ticketId(t)} type="button" className="tk-batch-chip mono" title="Take it out" onClick={() => tickets.toggle(t)}>
                <span className="tk-num tk-num-sm">{i + 1}</span>
                {ticketLabel(t)}
              </button>
            ))}
            <span className="tiny dim">Worked in this order</span>
          </>
        )}
      </div>
      <button type="button" className="tk-paste" onClick={onPaste}>
        Paste ids instead
      </button>
      {n > 0 && (
        <button type="button" className="icon-btn" aria-label="Clear the batch" title="Clear the batch" onClick={tickets.clearBatch}>
          <Stroke d={ICON.close} size={12} />
        </button>
      )}
      <button type="button" className="btn-cream tk-handin" disabled={n === 0 || tickets.handing} onClick={onSend}>
        <Stroke d={ICON.send} size={13} width={2.4} />
        <span className="col">
          <span>{tickets.handing ? "Handing in…" : `Hand in ${n}`}</span>
          <span className="tiny mono">into {repoName}</span>
        </span>
      </button>
    </footer>
  );
}
