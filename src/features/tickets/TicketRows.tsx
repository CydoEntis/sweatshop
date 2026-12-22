import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { shortAgo } from "../../shared/format";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Initials } from "../../shared/ui/PageBits";
import { StatusIcon, PriorityIcon, TypeIcon } from "./TicketIcons";
import {
  extraLabel,
  isStale,
  labelText,
  ticketType,
  type Hidden,
  type NeedsYou,
} from "./ticketList";
import { priorityOf, statusTone, type OnLine, type Priority, type Row } from "./tickets";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const stop = (fn: () => void) => (e: MouseEvent) => {
  e.stopPropagation();
  fn();
};

/** Arrow keys move between the rows on screen; a folded group has none, so it is skipped. */
function moveFocus(e: KeyboardEvent<HTMLElement>, by: number) {
  const rows = [...e.currentTarget.closest("[role=table]")?.querySelectorAll<HTMLElement>(".tl-row") ?? []];
  rows[rows.indexOf(e.currentTarget) + by]?.focus();
  e.preventDefault();
}

function Pick({
  pickable,
  onLine,
  place,
  onBatch,
}: {
  pickable: boolean;
  onLine?: OnLine;
  place: number;
  onBatch: () => void;
}) {
  if (!pickable) return <span className="tl-pick" />;
  if (onLine)
    return (
      <span className="tl-pick tl-lock" title="Already on the line">
        <Stroke d={ICON.lock} size={12} />
      </span>
    );
  if (place >= 0)
    return (
      <button
        type="button"
        className="tl-pick tl-num"
        title="Take it out of the batch"
        aria-label={`Number ${place + 1} in the batch: take it out`}
        onClick={stop(onBatch)}
      >
        {place + 1}
      </button>
    );
  return (
    <button
      type="button"
      className="tl-pick tl-add"
      title="Add to the batch (X)"
      aria-label="Add to the batch"
      onClick={stop(onBatch)}
    >
      <Stroke d={ICON.plus} size={12} width={2.4} />
    </button>
  );
}

/** One ticket, 40px: only what differs from its neighbours takes room. */
export function TicketRow({
  t,
  idText,
  now,
  place,
  pickable,
  onLine,
  chip,
  hidden,
  showStatus,
  showAssignee,
  onOpen,
  onBatch,
  onSend,
  onWork,
}: {
  t: Row;
  idText: string;
  now: number;
  place: number;
  pickable: boolean;
  onLine?: OnLine;
  /** The factory status chip, when the ticket is on the line. */
  chip?: ReactNode;
  hidden: Hidden;
  showStatus: boolean;
  showAssignee: boolean;
  onOpen: () => void;
  onBatch: () => void;
  onSend: () => void;
  /** None until it's known which repo the ticket goes to. */
  onWork?: () => void;
}) {
  const priority = priorityOf(t);
  const extra = extraLabel(t, hidden.labels);
  const tone = statusTone(t.status, t.statusType);
  const stale = isStale(t, now);
  const at = t.updated ? Date.parse(t.updated) : NaN;
  const who = t.assignees[0];
  return (
    <div
      className={`tl-row${place >= 0 ? " picked" : ""}`}
      role="row"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const k = e.key.toLowerCase();
        if (k === "enter") onOpen();
        else if (k === "arrowdown") moveFocus(e, 1);
        else if (k === "arrowup") moveFocus(e, -1);
        else if ((k === "x" || k === " ") && !onLine && pickable) {
          e.preventDefault();
          onBatch();
        } else if (k === "f" && !onLine && pickable) onSend();
      }}
    >
      <Pick pickable={pickable} onLine={onLine} place={place} onBatch={onBatch} />
      <span className="tl-prio-slot" title={cap(priority === "none" ? "no priority" : priority)}>
        <PriorityIcon priority={priority} />
      </span>
      <span className="tl-id mono">{idText}</span>
      <TypeIcon type={ticketType(t.labels)} />
      <span className="tl-title-line">
        <span className="tl-title">{t.title}</span>
        {chip}
      </span>
      {extra && (
        <span className="tl-label" title={extra.label.name}>
          <i style={{ background: extra.label.color ? `#${extra.label.color.replace(/^#/, "")}` : "var(--dim2)" }} />
          <span className="tl-label-name">{labelText(extra.label.name)}</span>
          {extra.more > 0 && <span className="mono">+{extra.more}</span>}
        </span>
      )}
      {showStatus && <StatusIcon tone={tone} name={t.status ?? "Open"} />}
      {showAssignee && (
        <span className="tl-who">{who ? <Initials name={who} /> : <i className="tl-nobody" title="Nobody" />}</span>
      )}
      <span className={`tl-age mono${stale ? " stale" : ""}`} title={stale ? "Untouched for over 30 days" : undefined}>
        {Number.isFinite(at) ? shortAgo(Math.max(0, now - at)) : "—"}
      </span>
      <span className="tl-actions">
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
          title={onWork ? "Work on it in a chat" : "Pick which repo it goes to first"}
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

/** A group's header: fold chevron, what it is, how many, and what state they're in. */
export function GroupHeader({
  name,
  count,
  summary,
  priority,
  folded,
  onToggle,
}: {
  name: string;
  count: number;
  summary?: string;
  priority?: Priority;
  folded: boolean;
  onToggle: () => void;
}) {
  return (
    <button type="button" className="tl-group" aria-expanded={!folded} onClick={onToggle}>
      <span className={`tl-chev${folded ? " folded" : ""}`}>
        <Stroke d={ICON.down} size={12} width={2.4} />
      </span>
      {priority && <PriorityIcon priority={priority} />}
      <b>{name}</b>
      <span className="mono tl-count">{count}</span>
      {summary && <span className="tl-summary">{summary}</span>}
    </button>
  );
}

const EYE = "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z";

export type NeedsAction = "urgent" | "security" | "stale" | "unassigned";

/** What wants a look, each a shortcut to the filter that shows it, and what the rows leave out. */
export function NeedsYouLine({
  needs,
  notes,
  capped,
  onPick,
}: {
  needs: NeedsYou;
  notes: string[];
  /** The tracker has more open than are shown. */
  capped: boolean;
  onPick: (a: NeedsAction) => void;
}) {
  const chips: { id: NeedsAction; n: number; words: string; dot: string }[] = [
    { id: "urgent", n: needs.urgent, words: "urgent", dot: "var(--pg-red)" },
    { id: "security", n: needs.security, words: "security", dot: "var(--pg-purple)" },
    { id: "stale", n: needs.stale, words: "untouched 30+ days", dot: "var(--accent)" },
    { id: "unassigned", n: needs.unassigned, words: "unassigned", dot: "var(--dim2)" },
  ];
  const shown = chips.filter((c) => c.n > 0);
  return (
    <div className="tl-needs">
      {shown.length > 0 && <span className="tl-needs-label">Needs you</span>}
      {shown.map((c) => (
        <button
          key={c.id}
          type="button"
          className="tl-chip"
          title={capped ? `${c.n} ${c.words} of the 50 shown` : undefined}
          onClick={() => onPick(c.id)}
        >
          <i style={{ background: c.dot }} />
          <b className="mono">{c.n}</b>
          {c.words}
        </button>
      ))}
      <span className="grow" />
      {notes.length > 0 && (
        <span className="tl-note" title="Hidden from every row because it's the same on all of them">
          <Stroke d={EYE} size={13} />
          {notes.join(" · ")}
        </span>
      )}
    </div>
  );
}
