import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  errorText,
  openWeb,
  trackerKeySave,
  type TicketSource,
} from "../../shared/api";
import { folderColor, plural } from "../../shared/format";
import { reportError } from "../../shared/problems";
import { CopyButton, ErrorNote } from "../../shared/ui/ErrorNote";
import { Experimental } from "../../shared/ui/Experimental";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Age, Initials, Labels } from "../../shared/ui/PageBits";
import { Select } from "../../shared/ui/Select";
import { Skeleton } from "../../shared/ui/Skeleton";
import { TrackerLogo } from "../../shared/ui/TrackerLogo";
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
  type Place,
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

/** One repo's tickets from its factory's tracker, to pick and hand to that factory. Read only toward the tracker. */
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
  const { line, mine, place, source, load } = tickets;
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
  const repoName = place?.name ?? "";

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

  if (!place) {
    return (
      <PageShell>
        <PageHead />
        <div className="tk-state">
          <h2 className="disp it">No repos yet</h2>
          <p className="dim">
            Open a project in a git repo and its GitHub issues show here. Linear
            shows too once its key is saved.
          </p>
          <button
            type="button"
            className="btn-cream"
            onClick={() => act.onFactory()}
          >
            <Stroke d={ICON.factory} size={14} />
            Set up a factory
          </button>
        </div>
      </PageShell>
    );
  }

  const head = (
    <PageHead
      tickets={tickets}
      ok={Boolean(load && !load.error && !load.loading)}
    />
  );
  if (!source) return null;
  if (load?.error) {
    return (
      <PageShell>
        {head}
        <NotConnected
          place={place}
          source={source}
          error={load.error}
          onCheck={tickets.refresh}
          onFactory={pickable ? () => act.onFactory(place.path) : undefined}
        />
      </PageShell>
    );
  }

  const bar = pickable ? (
    <BatchBar
      tickets={tickets}
      repoName={repoName}
      onSend={() => void send(tickets.batch)}
      onPaste={act.onPaste}
    />
  ) : (
    <FactoryOffer name={repoName} onSetup={() => act.onFactory(place.path)} />
  );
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
          pickable={pickable}
          handing={tickets.handing}
          result={result}
          onBack={() => setOpen(undefined)}
          onMove={(by) => {
            const next = flat[i + by];
            if (next) setOpen(ticketId(next));
          }}
          onSend={() => void send([opened])}
          onBatch={() => tickets.toggle(opened)}
          repo={place.path}
          act={act}
        />
        {bar}
      </div>
    );
  }

  const empty = !tickets.loading && tickets.rows.length === 0;
  return (
    <div className="pg-host">
      <div className="pg">
        <div className="pg-main">
          {head}
          {empty ? (
            <NoTickets
              source={source}
              web={place.repo?.web ?? null}
              onRefresh={tickets.refresh}
            />
          ) : (
            <>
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
              </div>
              {load?.more && (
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
                {tickets.loading && tickets.rows.length === 0 ? (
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
                          onWork={() => act.onWork(place.path, t)}
                          onOpenJob={act.onOpenJob}
                        />
                      ))}
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {bar}
    </div>
  );
}

function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="pg-host">
      <div className="pg">
        <div className="pg-main">{children}</div>
      </div>
    </div>
  );
}

/** The page's head: which repo, which tracker (a green dot once it reads; a menu when there's a choice), and when it last asked. */
function PageHead({ tickets, ok }: { tickets?: Tickets; ok?: boolean }) {
  const {
    place,
    source,
    sources = [],
    loading,
    refresh: onRefresh,
  } = tickets ?? {};
  const where =
    source === place?.repo?.config?.tracker ? place?.repo?.config : undefined;
  const detail =
    source === "linear"
      ? where?.project
        ? `team ${where.project}`
        : null
      : source === "plane"
        ? where?.project
          ? `project ${where.project}`
          : null
        : source === "github"
          ? (place?.repo?.web?.replace("https://github.com/", "") ?? null)
          : null;
  return (
    <header className="pg-head">
      <h1 className="disp it">Tickets</h1>
      <Experimental />
      {place && (
        <span className="tk-chip mono">
          <i
            className="fx-dot"
            style={{ background: folderColor(place.name) }}
          />
          {place.name}
        </span>
      )}
      {source && tickets && sources.length > 1 ? (
        <Select
          label="Tracker"
          value={source}
          options={sources.map((s) => ({
            value: s,
            name: trackerName(s),
            extra: <SourceTile source={s} />,
          }))}
          onChange={tickets.pickSource}
        />
      ) : (
        source && (
          <span className="tk-chip">
            <SourceTile source={source} />
            <b>{trackerName(source)}</b>
            {detail && <span className="mono tiny dim">{detail}</span>}
            {ok && <i className="tk-ok" title="Connected" />}
          </span>
        )
      )}
      <span className="grow" />
      {onRefresh && source && (
        <button
          type="button"
          className="pg-refresh"
          disabled={loading}
          onClick={onRefresh}
          title="Ask the tracker again"
        >
          <Stroke d={ICON.retry} size={13} />
          {loading ? "Updating…" : "Updated"}
        </button>
      )}
    </header>
  );
}

/** The tracker can't be read: which one and why, a key to fix it right here, or another tracker for the factory. */
function NotConnected({
  place,
  source,
  error,
  onCheck,
  onFactory,
}: {
  place: Place;
  source: TicketSource;
  error: string;
  onCheck: () => void;
  onFactory?: () => void;
}) {
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const keyed = source === "linear" || source === "plane";
  const gh = source === "github" && /auth|login|logged/i.test(error);
  const check = async () => {
    setProblem(undefined);
    if (keyed && key.trim()) {
      setSaving(true);
      try {
        await trackerKeySave(
          source,
          key.trim(),
          place.repo?.config?.planeUrl ?? undefined,
        );
        setKey("");
      } catch (e) {
        setProblem(errorText(e));
        return;
      } finally {
        setSaving(false);
      }
    }
    onCheck();
  };
  return (
    <div className="tk-state">
      <h2 className="disp it">Can't read {SOURCE_NAMES[source]} yet</h2>
      <p className="dim">
        Sweatshop can't read {place.name}'s tickets from {SOURCE_NAMES[source]}{" "}
        yet. Fix it here and the list loads.
      </p>
      <div className="tk-fix">
        <div className="row gap10">
          <SourceTile source={source} />
          <b>{SOURCE_NAMES[source]}</b>
          <span className="grow" />
          <span className="tk-off">Not connected yet</span>
        </div>
        <ErrorNote className="small" text={problem ?? error} />
        {keyed && (
          <input
            className="field mono"
            type="password"
            aria-label={`${SOURCE_NAMES[source]} API key`}
            placeholder={`${SOURCE_NAMES[source]} API key, kept in the OS keychain`}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void check()}
          />
        )}
        {gh && (
          <span className="wz-copy mono">
            gh auth login
            <CopyButton text="gh auth login" label="Copy gh auth login" />
          </span>
        )}
        <div className="row gap10">
          <button
            type="button"
            className="btn-cream"
            disabled={saving}
            onClick={() => void check()}
          >
            <Stroke d={ICON.retry} size={13} width={2.2} />
            {saving ? "Saving…" : "Check again"}
          </button>
          <span className="small dim">
            Sweatshop only reads tickets. It never edits, comments or moves
            them.
          </span>
        </div>
      </div>
      {onFactory && (
        <button type="button" className="wz-edit" onClick={onFactory}>
          Use a different tracker for this factory
        </button>
      )}
    </div>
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
    <div className="tk-state">
      <h2 className="disp it">No open tickets in {SOURCE_NAMES[source]}</h2>
      <p className="dim">
        Everything's closed, or nothing's been filed yet. New tickets show here
        once they're open.
      </p>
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
    </div>
  );
}

/** A repo with no factory: its tickets are all here to read and work on in a chat; a factory is an option, not a gate. */
function FactoryOffer({
  name,
  onSetup,
}: {
  name: string;
  onSetup: () => void;
}) {
  return (
    <footer className="tk-batch tk-offer">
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
          title="Work on it in a chat"
          aria-label="Work on it in a chat"
          onClick={stop(onWork)}
        >
          <Stroke d={ICON.chat} size={13} />
        </button>
      </span>
    </div>
  );
}

/** The tickets picked so far, in the order the factory will take them. */
function BatchBar({
  tickets,
  repoName,
  onSend,
  onPaste,
}: {
  tickets: Tickets;
  repoName: string;
  onSend: () => void;
  onPaste: () => void;
}) {
  const n = tickets.batch.length;
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    area.current?.scrollTo({ left: area.current.scrollWidth });
  }, [n]);
  return (
    <footer className="tk-batch">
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
          <span>{tickets.handing ? "Handing in…" : `Hand in ${n}`}</span>
          <span className="tiny mono">into {repoName}</span>
        </span>
      </button>
    </footer>
  );
}
