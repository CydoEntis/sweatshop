import { useState, type ReactNode } from "react";
import type { Helper } from "../../shared/types";
import { Dots } from "../../shared/ui/Dots";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { copyText } from "../chat/MessageParts";
import { Markdown } from "../chat/Markdown";
import { HelperTile } from "./Avatars";
import { CommandBox, DiffBox } from "./HelperCode";
import { changedFiles, checks, chatMessages, helperLabel, reportOf, splitFile, type Action, type ChatMessage, type Tone } from "./helperChat";

const KIND_ICON = {
  look: ICON.eye,
  search: ICON.search,
  edit: ICON.pencil,
  write: "M6 3h8l4 4v14H6zM14 3v4h4",
  run: "M4 7l5 5-5 5M12 18h8",
  other: ICON.out,
};

/** A file path with its folder muted and its name bold. */
export function FilePath({ path }: { path: string }) {
  const { dir, name } = splitFile(path);
  return (
    <span className="hs-path mono">
      <span className="hs-dir">{dir}</span>
      <b>{name}</b>
    </span>
  );
}

function Tile({ kind, bad }: { kind: keyof typeof KIND_ICON; bad?: boolean }) {
  const tone = bad ? "bad" : kind === "edit" || kind === "write" ? "edit" : kind === "run" ? "run" : "look";
  return (
    <span className={`hs-tile ${tone}`} aria-hidden>
      <Stroke d={KIND_ICON[kind]} size={14} width={2} />
    </span>
  );
}

/** What one action line says when closed: its tile, its verb, its target, and how it went. */
function Summary({ a }: { a: Action }) {
  switch (a.type) {
    case "fold":
      return (
        <>
          <Tile kind={a.steps.every((s) => s.verb === "Search") ? "search" : "look"} />
          <b className="hs-verb">{a.label}</b>
          <span className="hs-names mono ellipsis">{a.names.join(", ")}</span>
        </>
      );
    case "edit":
      return (
        <>
          <Tile kind={a.verb === "Wrote" ? "write" : "edit"} bad={a.failed} />
          <b className="hs-verb">{a.verb}</b>
          <FilePath path={a.path} />
          <span className="grow" />
          <span className="hs-counts mono">
            {a.added > 0 && <span className="good">+{a.added}</span>}
            {a.removed > 0 && <span className="bad">−{a.removed}</span>}
          </span>
        </>
      );
    case "run":
      return (
        <>
          <Tile kind="run" bad={a.state === "failed"} />
          <b className="hs-verb">Ran</b>
          <span className="hs-cmdline mono ellipsis">{a.command}</span>
          <span className="grow" />
          {a.state === "running" ? <Dots color="var(--yellow)" small /> : <span className={`hs-result ${a.state === "failed" ? "bad" : "good"}`}>{a.state}</span>}
        </>
      );
    case "other":
      return (
        <>
          <Tile kind="other" />
          <b className="hs-verb">{a.verb}</b>
          <span className="hs-cmdline mono ellipsis">{a.target}</span>
        </>
      );
  }
}

function Opened({ a }: { a: Action }) {
  switch (a.type) {
    case "edit":
      return a.diff.length ? <DiffBox rows={a.diff} path={a.path} /> : <div className="hs-none">The change itself was not kept.</div>;
    case "run":
      return <CommandBox command={a.command} output={a.output} running={a.state === "running"} />;
    case "fold":
      return (
        <div className="hs-code mono">
          {a.steps.map((s, i) => (
            <div key={s.callId + i} className="hs-out plain">
              {s.verb === "Read" ? "Read " : "Searched "}
              {a.names[i]}
            </div>
          ))}
        </div>
      );
    case "other":
      return null;
  }
}

/** The line under a message: folded, and click anywhere on it to open or close. */
function ActionLine({ a }: { a: Action }) {
  const [open, setOpen] = useState(false);
  const openable = a.type !== "other";
  return (
    <div className="hs-act">
      <button type="button" className="hs-act-head" aria-expanded={openable ? open : undefined} disabled={!openable} onClick={() => setOpen(!open)}>
        <Summary a={a} />
        {openable && (
          <span className={`hs-chev${open ? " open" : ""}`}>
            <Stroke d={ICON.chevron} size={14} width={2.2} />
          </span>
        )}
      </button>
      {open && <Opened a={a} />}
    </div>
  );
}

const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`hs-pill ${tone}`}>{children}</span>;

/** One message in the run; the avatar and name only on the first. */
function Message({ m, head, helper, now: isNow, onToast }: { m: ChatMessage; head: boolean; helper: Helper; now: boolean; onToast: (t: string) => void }) {
  return (
    <div className={`hs-msg msgin${head ? " head" : ""}`}>
      <span className="hs-av">{head && <HelperTile look={helper.look} />}</span>
      <div className="hs-body">
        {head && <span className="hs-name">{helperLabel(helper.badge)}</span>}
        {isNow && <Pill tone="work">NOW</Pill>}
        {m.text && (
          <div className="reply-text">
            <Markdown text={m.text} onCopied={onToast} />
          </div>
        )}
        {m.action && <ActionLine a={m.action} />}
      </div>
    </div>
  );
}

function Report({ helper, folder, onChanges, onAsk, onToast }: { helper: Helper; folder: string; onChanges: () => void; onAsk: (words: string) => void; onToast: (t: string) => void }) {
  const report = reportOf(helper);
  if (!report) return null;
  const files = changedFiles(helper.log, folder);
  const ran = checks(helper.log, folder);
  const copy = [report.why, report.text].filter(Boolean).join("\n\n");
  return (
    <div className="hs-msg msgin head">
      <span className="hs-av">
        <HelperTile look={helper.look} />
      </span>
      <div className="hs-body">
        <span className="hs-name">
          {helperLabel(helper.badge)}
          {report.pill && <Pill tone={report.pill.tone}>{report.pill.text}</Pill>}
        </span>
        {report.why && (
          <div className="hs-why" role="alert">
            {report.why}
          </div>
        )}
        {report.text && (
          <div className="reply-text">
            <Markdown text={report.text} onCopied={onToast} />
          </div>
        )}
        {(files.length > 0 || ran.length > 0) && (
          <div className="hs-chips">
            {files.map((f) => (
              <button key={f.path} type="button" className="hs-chip" title="Open the changes" onClick={onChanges}>
                <span className="hs-chip-name mono">{splitFile(f.path).name}</span>
                <span className="good mono">+{f.added}</span>
                <span className="bad mono">−{f.removed}</span>
              </button>
            ))}
            {ran.map((c) => (
              <span key={c.command} className="hs-chip check">
                <span className="mono">{c.command}</span>
                <span className={c.passed ? "good" : "bad"}>{c.passed ? "passed" : "failed"}</span>
              </span>
            ))}
          </div>
        )}
        <div className="hs-report-foot">
          {copy && (
            <button type="button" className="hs-link" onClick={() => copyText(copy, onToast, "Report")}>
              <Stroke d={ICON.copy} size={13} width={2} />
              Copy report
            </button>
          )}
          {report.askWords && (
            <button type="button" className="pg-btn" onClick={() => onAsk(report.askWords ?? "")}>
              Ask the foreman
            </button>
          )}
          {report.text && <span className="hs-muted">Report sent to the foreman.</span>}
        </div>
      </div>
    </div>
  );
}

/** The helper's side of the conversation: each step as a message, then the report. */
export function HelperMessages({ helper, folder, onChanges, onAsk, onToast }: { helper: Helper; folder: string; onChanges: () => void; onAsk: (words: string) => void; onToast: (t: string) => void }) {
  const messages = chatMessages(helper.log, folder);
  const live = helper.status === "working";
  return (
    <>
      {messages.length === 0 && !helper.outcome && <span className="hs-muted">{live ? "Clocking in…" : "No work log came back for this employee."}</span>}
      {messages.map((m, i) => (
        <Message key={m.id} m={m} head={i === 0} helper={helper} now={live && i === messages.length - 1} onToast={onToast} />
      ))}
      {live && (
        <div className="hs-working">
          <Dots color="var(--accent)" />
          <span>Working</span>
          <span className="hs-muted mono">step {helper.tools}</span>
        </div>
      )}
      <Report helper={helper} folder={folder} onChanges={onChanges} onAsk={onAsk} onToast={onToast} />
    </>
  );
}
