import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  openWeb,
  type TicketSource,
  type TicketSpot,
} from "../../shared/api";
import { folderColor, plural } from "../../shared/format";
import { reportError } from "../../shared/problems";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { Modal } from "../../shared/ui/Dialogs";
import { Experimental } from "../../shared/ui/Experimental";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Age, Initials, Labels } from "../../shared/ui/PageBits";
import { Select } from "../../shared/ui/Select";
import { Skeleton } from "../../shared/ui/Skeleton";
import { TrackerLogo } from "../../shared/ui/TrackerLogo";
import { ConnectAccount } from "../accounts/ConnectAccount";
import type { ConnectTracker } from "../accounts/connections";
import { TicketPage } from "./TicketPage";
import {
  GROUPS,
  groupTickets,
  keepTicket,
  PRIORITIES,
  PRIORITY_BARS,
  priorityOf,
  SOURCE_NAMES,
  sortTickets,
  statusTone,
  TICKET_SORTS,
  ticketId,
  viewCounts,
  VIEWS,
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
  /** A repo's factory settings, or setting one up (on this repo, when one is given). */
  onFactory: (repo?: string) => void;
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
export const ticketLabel = (t: Row) =>
  t.source === "github" ? `#${t.key}` : t.key;

export function openTicket(t: Row) {
  if (t.url)
    openWeb(t.url).catch((e: unknown) =>
      reportError("Couldn't open the ticket", e),
    );
}

/** One spot's tickets in a tracker, to read, work on in a chat, or pick and hand to the factory
 * they go to. Read only toward the tracker. */
export function TicketsPage({
  tickets,
  filters,
  onFilters,
  now,
  act,
}: {
  tickets: Tickets;
  filters: Filters;
  onFilters: (f: Filters) => void;
  now: number;
  act: TicketActions;
}) {
  const [sort, setSort] = useState<TicketSort>("updated");
  const [up, setUp] = useState(false);
  const [group, setGroup] = useState<Group>("none");
  const [open, setOpen] = useState<string>();
  const [result, setResult] = useState<string>();
  const set = (patch: Partial<Filters>) => onFilters({ ...filters, ...patch });
  const { line, mine, spot, load } = tickets;
  const shown = sortTickets(
    tickets.rows.filter((t) => keepTicket(t, filters, line, mine)),
    sort,
    up,
  );
  const groups = groupTickets(shown, group);
  const flat = groups.flatMap((g) => g.rows);
  const labels = useMemo(
    () =>
      [
        ...new Set(tickets.rows.flatMap((t) => t.labels.map((l) => l.name))),
      ].sort(),
    [tickets.rows],
  );
  const counts = viewCounts(tickets.rows, line, mine);
  const opened =
    flat.find((t) => ticketId(t) === open) ??
    tickets.rows.find((t) => ticketId(t) === open);
  const batchIndex = (t: Row) =>
    tickets.batch.findIndex((b) => ticketId(b) === ticketId(t));
  const pickable = Boolean(tickets.repo?.config);
  const repoName = tickets.targetPlace?.name ?? "";
  const target = tickets.target;
  const work = target ? (t: Row) => act.onWork(target, t) : undefined;

  const send = async (list: Row[]) => {
    setResult(undefined);
    const done = await tickets.handIn(list);
    const bad = done.failed.map((f) => `${f.key}: ${f.error}`).join(" · ");
    setResult(
      done.failed.length
        ? `${plural(done.ok, "ticket")} handed in. Not taken: ${bad}`
        : `${plural(done.ok, "ticket")} handed in to ${repoName}.`,
    );
  };

  const source = spot?.tracker;
  const broken = Boolean(spot && load?.error);
  const head = (
    <PageHead
      tickets={tickets}
      ok={Boolean(load && !load.error && !load.loading)}
    />
  );

  const bar = (
    <SendBar
      tickets={tickets}
      onSend={() => void send(tickets.batch)}
      onPaste={act.onPaste}
      onSetup={() => act.onFactory(target)}
    />
  );
  if (opened && !broken) {
    const i = flat.findIndex((t) => ticketId(t) === open);
    return (
      <div className="pg-host">
        <TicketPage
          t={opened}
          repoName={repoName}
          place={i >= 0 ? { n: i + 1, of: flat.length } : undefined}
          onLine={line.get(ticketId(opened))}
          inBatch={batchIndex(opened) >= 0}
          pickable={pickable}
          handing={tickets.handing}
          result={result}
          onWork={work && (() => work(opened))}
          onBack={() => setOpen(undefined)}
          onMove={(by) => {
            const next = flat[i + by];
            if (next) setOpen(ticketId(next));
          }}
          onSend={() => void send([opened])}
          onBatch={() => tickets.toggle(opened)}
          act={act}
        />
        {bar}
      </div>
    );
  }

  // What the table says when it has no rows: no tracker yet, one it can't read, or none open.
  const note = !spot ? (
    <TableNote title="Connect a ticket tracker">
      <span className="dim">Pick one on the left, or connect Linear.</span>
      <button
        type="button"
        className="btn-cream"
        onClick={() => tickets.pick({ tracker: "linear" })}
      >
        <TrackerLogo source="linear" size={14} />
        Connect Linear
      </button>
    </TableNote>
  ) : load?.error ? (
    <NotConnected
      spot={spot}
      error={load.error}
      onCheck={tickets.refresh}
      onFactory={
        pickable && target && tickets.repo?.config?.tracker === spot.tracker
          ? () => act.onFactory(target)
          : undefined
      }
    />
  ) : !tickets.loading && tickets.rows.length === 0 ? (
    <NoTickets
      source={spot.tracker}
      web={tickets.web}
      onRefresh={tickets.refresh}
    />
  ) : undefined;
  return (
    <div className="pg-host">
      <div className="pg">
        <div className="pg-main">
          {head}
          <div className="pg-tabs" role="tablist" aria-label="Views">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={filters.view === v.id}
                className={`pg-filter${filters.view === v.id ? " on" : ""}`}
                onClick={() => set({ view: v.id })}
              >
                {v.name}
                <span className="pg-count">{counts[v.id]}</span>
              </button>
            ))}
            <span className="grow" />
            <Select
              label="Group"
              value={group}
              options={GROUPS.map((g) => ({
                value: g.id,
                name: g.id === "none" ? "Group" : `Group: ${g.name}`,
              }))}
              onChange={setGroup}
            />
            <Select
              label="Sort"
              value={sort}
              options={TICKET_SORTS.map((s) => ({
                value: s.id,
                name: `Sort: ${s.name}`,
              }))}
              onChange={setSort}
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={up ? "Oldest first" : "Newest first"}
              onClick={() => setUp(!up)}
            >
              <Stroke d={up ? ICON.up : ICON.down} size={13} width={2.4} />
            </button>
          </div>
          <div className="pg-tools">
            <label className="pg-search">
              <Stroke d={ICON.search} size={13} />
              <input
                className="field"
                placeholder="Search id, title or label"
                value={filters.search}
                onChange={(e) => set({ search: e.target.value })}
              />
            </label>
            <Select
              label="Status"
              value={filters.status}
              options={STATUS_OPTIONS}
              onChange={(status) => set({ status })}
            />
            <Select
              label="Label"
              value={filters.label}
              options={[
                { value: "", name: "Label: any" },
                ...labels.map((l) => ({ value: l, name: l })),
              ]}
              onChange={(label) => set({ label })}
            />
            <Select
              label="Priority"
              value={filters.priority}
              options={[
                { value: "" as Priority | "", name: "Priority: any" },
                ...PRIORITIES.map((p) => ({ value: p, name: cap(p) })),
              ]}
              onChange={(priority) => set({ priority })}
            />
            {spot?.tracker === "linear" && <LinearScope tickets={tickets} />}
          </div>
          {load?.more && source && (
            <p className="pg-note small dim">
              {SOURCE_NAMES[source]} has more than 50 open. Showing the
              newest 50; search to narrow.
            </p>
          )}
          {result && <p className="pg-note small">{result}</p>}

          <div
            className="pg-table scrolly"
            role="table"
            aria-label="Tickets"
          >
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
            {note ?? (tickets.loading && tickets.rows.length === 0 ? (
              <Skeleton rows={7} label="Loading tickets" icon />
            ) : flat.length === 0 ? (
              <p className="pg-empty">
                Nothing matches. Clear the search or a filter.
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
                      pickable={pickable}
                      onLine={line.get(ticketId(t))}
                      onOpen={() => setOpen(ticketId(t))}
                      onBatch={() => tickets.toggle(t)}
                      onSend={() => void send([t])}
                      onWork={work && (() => work(t))}
                      onOpenJob={act.onOpenJob}
                    />
                  ))}
                </div>
              ))
            ))}
          </div>
        </div>
      </div>
      {spot && !broken && bar}
    </div>
  );
}

/** A Linear page's Team and Project filters: a team is a place of its own, so picking one reads it; a project narrows the one open. */
function LinearScope({ tickets }: { tickets: Tickets }) {
  const teams = tickets.groups.find((g) => g.tracker === "linear")?.items ?? [];
  const projects = tickets.projectChoices;
  return (
    <>
      {teams.length > 1 && (
        <Select
          label="Team"
          value={tickets.item?.id ?? ""}
          options={teams.map((t) => ({ value: t.id, name: t.name }))}
          onChange={(id) => {
            const next = teams.find((t) => t.id === id);
            if (next) tickets.pick(next.spot);
          }}
        />
      )}
      {projects.length > 0 && (
        <Select
          label="Project"
          value={tickets.project ?? ""}
          options={[{ value: "", name: "All projects" }, ...projects.map((p) => ({ value: p.id, name: p.name }))]}
          onChange={tickets.pickProject}
        />
      )}
    </>
  );
}

/** A message in the table's body, where the rows would be. */
function TableNote({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="tk-state" role="row">
      <h2 className="disp it">{title}</h2>
      {children}
    </div>
  );
}

/** Where in the tracker a spot is, in a few words beside its name. */
function spotDetail(spot: TicketSpot, tickets: Tickets): string | null {
  if (spot.tracker === "github")
    return tickets.web?.replace("https://github.com/", "") ?? null;
  if (spot.tracker === "linear") return spot.team ?? "every team";
  if (spot.tracker === "plane") return `${spot.workspace} · ${spot.project}`;
  return ".factory/tickets/";
}

/** The page's head: which tracker and where in it (a green dot once it reads), and when it last asked. */
function PageHead({ tickets, ok }: { tickets?: Tickets; ok?: boolean }) {
  const spot = tickets?.spot;
  return (
    <header className="pg-head tk-page-head">
      <h1 className="disp it">Tickets</h1>
      <Experimental />
      {spot && tickets && (
        <span className="tk-chip">
          <SourceTile source={spot.tracker} />
          <b>{tickets.item?.name ?? trackerName(spot.tracker)}</b>
          <span className="mono tiny dim">{spotDetail(spot, tickets)}</span>
          {ok && <i className="tk-ok" title="Connected" />}
        </span>
      )}
      <span className="grow" />
      {tickets && spot && (
        <button
          type="button"
          className="pg-refresh"
          disabled={tickets.loading}
          onClick={tickets.refresh}
          title="Ask the tracker again"
        >
          <Stroke d={ICON.retry} size={13} />
          {tickets.loading ? "Updating…" : "Updated"}
        </button>
      )}
    </header>
  );
}

/** The tracker can't be read: which one and why, a key to fix it right here, or another tracker
 * for the factory these tickets go to. */
function NotConnected({
  spot,
  error,
  onCheck,
  onFactory,
}: {
  spot: TicketSpot;
  error: string;
  onCheck: () => void;
  onFactory?: () => void;
}) {
  const [connecting, setConnecting] = useState(false);
  const source = spot.tracker;
  const connectable = source === "linear" || source === "plane" || (source === "github" && /auth|login|logged/i.test(error));
  return (
    <TableNote title={`Connect ${SOURCE_NAMES[source]}`}>
      <div className="tk-fix">
        <div className="row gap10">
          <SourceTile source={source} />
          <b>{SOURCE_NAMES[source]}</b>
          <span className="grow" />
          <span className="tk-off">Not connected yet</span>
        </div>
        <ErrorNote className="small" text={error} />
        <div className="row gap10">
          {connectable && (
            <button type="button" className="btn-cream" onClick={() => setConnecting(true)}>
              <TrackerLogo source={source} size={14} />
              Connect {SOURCE_NAMES[source]}
            </button>
          )}
          <button type="button" className="pg-btn" onClick={onCheck}>
            <Stroke d={ICON.retry} size={13} width={2.2} />
            Check again
          </button>
        </div>
      </div>
      {onFactory && (
        <button type="button" className="wz-edit" onClick={onFactory}>
          Use a different tracker for this factory
        </button>
      )}
      {connecting && (
        <Modal label={`Connect ${SOURCE_NAMES[source]}`} width={560} onClose={() => setConnecting(false)}>
          <ConnectAccount
            tracker={source as ConnectTracker}
            connected={false}
            onDone={() => {
              setConnecting(false);
              onCheck();
            }}
          />
        </Modal>
      )}
    </TableNote>
  );
}

/** Read fine, and nothing's open. */
function NoTickets({
  source,
  web,
  onRefresh,
}: {
  source: TicketSource;
  web: string | null;
  onRefresh: () => void;
}) {
  const link = source === "github" && web ? `${web}/issues` : null;
  return (
    <TableNote title={`No open tickets in ${SOURCE_NAMES[source]}`}>
      <div className="row gap10">
        <button type="button" className="pg-btn" onClick={onRefresh}>
          <Stroke d={ICON.retry} size={13} />
          Refresh
        </button>
        {link && (
          <a className="pg-btn" href={link} target="_blank" rel="noreferrer">
            <Stroke d={ICON.out} size={13} />
            Open GitHub issues
          </a>
        )}
      </div>
    </TableNote>
  );
}

const trackerName = (s: TicketSource) =>
  s === "github" ? "GitHub issues" : SOURCE_NAMES[s];

export function SourceTile({ source }: { source: TicketSource }) {
  return (
    <span className="tk-tile" aria-hidden>
      <TrackerLogo source={source} size={14} />
    </span>
  );
}

export function OnLineChip({
  at,
  onOpen,
}: {
  at: OnLine;
  onOpen: (dir: string) => void;
}) {
  const [cls, say] =
    at.kind === "pr"
      ? ["pr", `PR #${at.pr}`]
      : at.kind === "waiting"
        ? ["waiting", "Waiting on you"]
        : ["moving", `In ${at.station}`];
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
  return (
    <span className={`tk-status ${statusTone(status)}`}>
      {status ?? "Open"}
    </span>
  );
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
      {word && (
        <span className="tk-prio-word">{p === "none" ? "None" : cap(p)}</span>
      )}
    </span>
  );
}

function TicketRow({
  t,
  now,
  place,
  pickable,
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
  pickable: boolean;
  onLine?: OnLine;
  onOpen: () => void;
  onBatch: () => void;
  onSend: () => void;
  /** None until it's known which repo the ticket goes to. */
  onWork?: () => void;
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
        else if (e.key.toLowerCase() === "x" && !onLine && pickable) onBatch();
        else if (e.key.toLowerCase() === "f" && !onLine && pickable) onSend();
      }}
    >
      {!pickable ? (
        <span />
      ) : onLine ? (
        <span className="tk-lock" title="Already on the line">
          <Stroke d={ICON.lock} size={12} />
        </span>
      ) : place >= 0 ? (
        <button
          type="button"
          className="tk-num"
          title="Take it out of the batch"
          aria-label={`Number ${place + 1} in the batch: take it out`}
          onClick={stop(onBatch)}
        >
          {place + 1}
        </button>
      ) : (
        <button
          type="button"
          className="tk-add"
          title="Add to the batch (X)"
          aria-label="Add to the batch"
          onClick={stop(onBatch)}
        >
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
        {pickable && (
          <button
            type="button"
            className="icon-btn"
            title="Send to the factory now (F)"
            aria-label="Send to the factory now"
            disabled={Boolean(onLine)}
            onClick={stop(onSend)}
          >
            <Stroke d={ICON.factory} size={13} />
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          title={
            onWork ? "Work on it in a chat" : "Pick which repo it goes to first"
          }
          aria-label="Work on it in a chat"
          disabled={!onWork}
          onClick={onWork && stop(onWork)}
        >
          <Stroke d={ICON.chat} size={13} />
        </button>
      </span>
    </div>
  );
}

/** Where the tickets go, as a pick: factories first, then repos with none yet. */
function TargetPick({ tickets }: { tickets: Tickets }) {
  if (tickets.fixed)
    return (
      <span className="tk-into small">
        <span className="tiny strong dim">INTO</span>
        <span className="mono">{tickets.targetPlace?.name}</span>
      </span>
    );
  return (
    <span className="tk-into">
      <span className="tiny strong dim">INTO</span>
      <Select
        label="Which repo these go to"
        value={tickets.target ?? ""}
        options={[
          ...(tickets.target ? [] : [{ value: "", name: "Pick a repo" }]),
          ...tickets.places.map((p) => ({
            value: p.path,
            name: p.repo ? p.name : `${p.name} (no factory)`,
            extra: (
              <i className="fx-dot" style={{ background: folderColor(p.name) }} />
            ),
          })),
        ]}
        onChange={(path) => path && tickets.pickTarget(path)}
      />
    </span>
  );
}

/**
 * The foot of the page: the repo the tickets go to, and, when it has a factory, the tickets
 * picked so far in the order it will take them. A repo with no factory still takes them in a
 * chat; a factory there is offered, not required.
 */
function SendBar({
  tickets,
  onSend,
  onPaste,
  onSetup,
}: {
  tickets: Tickets;
  onSend: () => void;
  onPaste: () => void;
  onSetup: () => void;
}) {
  const n = tickets.batch.length;
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    area.current?.scrollTo({ left: area.current.scrollWidth });
  }, [n]);
  const name = tickets.targetPlace?.name;
  if (!tickets.target)
    return (
      <footer className="tk-batch tk-offer">
        <TargetPick tickets={tickets} />
        <span className="grow small dim">
          No factory reads these yet. Pick which repo they go to, to work on
          them in a chat or hand them to its factory.
        </span>
      </footer>
    );
  if (!tickets.repo?.config)
    return (
      <footer className="tk-batch tk-offer">
        <TargetPick tickets={tickets} />
        <Stroke d={ICON.factory} size={14} />
        <span className="grow small dim">
          Want these worked for you? A factory for {name} turns picked tickets
          into draft pull requests.
        </span>
        <button type="button" className="pg-btn" onClick={onSetup}>
          Set up a factory
        </button>
      </footer>
    );
  return (
    <footer className="tk-batch">
      <TargetPick tickets={tickets} />
      <div className="tk-batch-list" ref={area}>
        {n === 0 ? (
          <span className="small dim">
            Press + on a ticket, or X, to add it. They're worked in the order
            you pick them.
          </span>
        ) : (
          <>
            {tickets.batch.map((t, i) => (
              <button
                key={ticketId(t)}
                type="button"
                className="tk-batch-chip mono"
                title="Take it out"
                onClick={() => tickets.toggle(t)}
              >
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
        <button
          type="button"
          className="icon-btn"
          aria-label="Clear the batch"
          title="Clear the batch"
          onClick={tickets.clearBatch}
        >
          <Stroke d={ICON.close} size={12} />
        </button>
      )}
      <button
        type="button"
        className="btn-cream tk-handin"
        disabled={n === 0 || tickets.handing}
        onClick={onSend}
      >
        <Stroke d={ICON.send} size={13} width={2.4} />
        <span className="col">
          <span>{tickets.handing ? "Handing in…" : n === 0 ? "Pick tickets to hand in" : `Hand in ${n}`}</span>
          <span className="tiny mono">into {name}</span>
        </span>
      </button>
    </footer>
  );
}
