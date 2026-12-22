import { useEffect, useState } from "react";
import { errorText, trackerTicketText } from "../../shared/api";
import { reportError } from "../../shared/problems";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Age, Initials, LabelChip } from "../../shared/ui/PageBits";
import { Skeleton } from "../../shared/ui/Skeleton";
import { Markdown } from "../chat/Markdown";
import {
  OnLineChip,
  openTicket,
  PriorityMark,
  SourceTile,
  StatusPill,
  ticketLabel,
  type TicketActions,
} from "./TicketsPage";
import { loadId, SOURCE_NAMES, type OnLine, type Row } from "./tickets";

/** The factory's copy starts with "# title"; the page shows the title itself. */
const withoutTitle = (text: string, title: string) =>
  text
    .replace(
      new RegExp(
        `^#\\s*${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\n`,
      ),
      "",
    )
    .trim();

/** One ticket, read in full, like the tracker's own page. Keys: F send, X batch, J/K next and previous, Esc back. */
export function TicketPage(p: {
  t: Row;
  /** The repo it goes to, when that's known. */
  repoName: string;
  place?: { n: number; of: number };
  onLine?: OnLine;
  inBatch: boolean;
  /** False while just browsing a repo with no factory: nothing can be handed in. */
  pickable: boolean;
  handing: boolean;
  result?: string;
  onBack: () => void;
  onMove: (by: 1 | -1) => void;
  onSend: () => void;
  onBatch: () => void;
  /** None until it's known which repo the ticket goes to. */
  onWork?: () => void;
  act: TicketActions;
}) {
  const { t, onLine } = p;
  const [text, setText] = useState<string>();
  const [error, setError] = useState<string>();
  // Each fresh list brings new rows; only another ticket, or another place, reads it again.
  const where = loadId(t.spot);
  useEffect(() => {
    let live = true;
    setText(undefined);
    setError(undefined);
    trackerTicketText(t.spot, t.key).then(
      (got) => live && setText(got),
      (e: unknown) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [where, t.key]); // the spot changes only when its id does

  const keys = {
    onBack: p.onBack,
    onMove: p.onMove,
    onSend: p.onSend,
    onBatch: p.onBatch,
    free: !onLine && p.pickable,
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        el?.closest("input, textarea, [contenteditable], [role=dialog]")
      )
        return;
      const k = e.key.toLowerCase();
      if (k === "escape") keys.onBack();
      else if (k === "j") keys.onMove(1);
      else if (k === "k") keys.onMove(-1);
      else if (k === "f" && keys.free) keys.onSend();
      else if (k === "x" && keys.free) keys.onBatch();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const copyId = () =>
    navigator.clipboard.writeText(ticketLabel(t)).then(
      () => p.act.onCopied("Id copied"),
      (e: unknown) => reportError("Couldn't copy", e),
    );

  return (
    <div className="pg tk-page with-side">
      <div className="pg-main scrolly">
        <div className="tk-crumbs">
          <button type="button" className="pg-back" onClick={p.onBack}>
            <Stroke d={ICON.left} size={13} width={2.4} />
            Tickets
          </button>
          <span className="dim">/</span>
          <SourceTile source={t.source} />
          <span className="dim">{SOURCE_NAMES[t.source]}</span>
          <span className="dim">/</span>
          <span className="mono strong">{ticketLabel(t)}</span>
          <span className="grow" />
          {p.place && (
            <span className="mono tiny dim">
              {p.place.n} of {p.place.of}
            </span>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous ticket (K)"
            title="Previous (K)"
            onClick={() => p.onMove(-1)}
          >
            <Stroke d={ICON.up} size={13} width={2.4} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Next ticket (J)"
            title="Next (J)"
            onClick={() => p.onMove(1)}
          >
            <Stroke d={ICON.down} size={13} width={2.4} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Copy the id"
            title="Copy the id"
            onClick={() => void copyId()}
          >
            <Stroke d={ICON.copy} size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Open in ${SOURCE_NAMES[t.source]}`}
            title={`Open in ${SOURCE_NAMES[t.source]}`}
            disabled={!t.url}
            onClick={() => openTicket(t)}
          >
            <Stroke d={ICON.out} size={13} />
          </button>
        </div>
        <article className="tk-article">
          <h1 className="tk-h1">{t.title}</h1>
          <div className="row gap8 wrap">
            {onLine ? (
              <button
                type="button"
                className="btn-cream tk-send"
                onClick={() => p.act.onOpenJob(onLine.dir)}
              >
                <Stroke d={ICON.factory} size={14} />
                <span className="col">
                  <span>
                    {onLine.kind === "pr"
                      ? `PR #${onLine.pr}`
                      : onLine.kind === "waiting"
                        ? "Waiting on you"
                        : `In ${onLine.station}`}
                  </span>
                  <span className="tiny mono">open it on the floor</span>
                </span>
              </button>
            ) : (
              p.pickable && (
                <button
                  type="button"
                  className="btn-cream tk-send"
                  disabled={p.handing}
                  onClick={p.onSend}
                >
                  <Stroke d={ICON.factory} size={14} />
                  <span className="col">
                    <span>{p.handing ? "Handing in…" : "Send to factory"}</span>
                    <span className="tiny mono">into {p.repoName}</span>
                  </span>
                </button>
              )
            )}
            {!onLine && p.pickable && (
              <button type="button" className="pg-btn" onClick={p.onBatch}>
                <Stroke
                  d={p.inBatch ? ICON.tick : ICON.plus}
                  size={13}
                  width={2.4}
                />
                {p.inBatch ? "In the batch" : "Add to batch"}
              </button>
            )}
            <button
              type="button"
              className="pg-btn"
              disabled={!p.onWork}
              title={p.onWork ? undefined : "Pick which repo it goes to, below"}
              onClick={p.onWork}
            >
              <Stroke d={ICON.chat} size={13} />
              {p.onWork ? `Work on it in ${p.repoName}` : "Work on it in a chat"}
            </button>
          </div>
          {p.result && <p className="pg-note small">{p.result}</p>}
          {error && (
            <ErrorNote
              className="small"
              lead="Couldn't read the ticket"
              text={error}
            />
          )}
          {text === undefined && !error ? (
            <Skeleton rows={6} label="Reading the ticket" />
          ) : (
            text !== undefined && (
              <Markdown
                text={withoutTitle(text, t.title) || "_No description._"}
                numbered
                onCopied={p.act.onCopied}
              />
            )
          )}
        </article>
      </div>
      <aside className="pg-side tk-props" aria-label="Properties">
        <dl className="pg-props">
          <dt>Status</dt>
          <dd>
            <StatusPill status={t.status} />
          </dd>
          <dt>Priority</dt>
          <dd>
            <PriorityMark t={t} />
          </dd>
          <dt>Assignee</dt>
          <dd>
            {t.assignees.length ? (
              <span className="col gap4">
                {t.assignees.map((a) => (
                  <span key={a} className="row gap6">
                    <Initials name={a} />
                    {a}
                  </span>
                ))}
              </span>
            ) : (
              <span className="dim">No one</span>
            )}
          </dd>
          <dt>Labels</dt>
          <dd className="pg-labels wrap">
            {t.labels.length ? (
              t.labels.map((l) => <LabelChip key={l.name} {...l} />)
            ) : (
              <span className="dim">None</span>
            )}
          </dd>
          <dt>Source</dt>
          <dd className="row gap6">
            <SourceTile source={t.source} />
            {SOURCE_NAMES[t.source]}
          </dd>
          <dt>Goes to</dt>
          <dd className="mono">
            {p.repoName || <span className="dim">Not picked yet</span>}
          </dd>
          <dt>Updated</dt>
          <dd>
            <Age at={t.updated} now={Date.now()} /> ago
          </dd>
          <dt>Line</dt>
          <dd>
            {onLine ? (
              <OnLineChip at={onLine} onOpen={p.act.onOpenJob} />
            ) : (
              <span className="dim">Not on the line</span>
            )}
          </dd>
        </dl>
        <p className="tiny faint">
          <b>F</b> send · <b>X</b> batch · <b>J/K</b> next/prev · <b>Esc</b>{" "}
          back
        </p>
        <p className="tiny faint">
          Sweatshop never edits, comments on, assigns or moves a ticket.
        </p>
      </aside>
    </div>
  );
}
