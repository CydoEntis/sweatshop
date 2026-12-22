import { ErrorNote } from "../../shared/ui/ErrorNote";
import { Skeleton } from "../../shared/ui/Skeleton";
import { useEffect, useMemo, useRef, useState } from "react";
import { errorText, factoryFile, followJob, type FactoryAct, type StationRun } from "../../shared/api";
import { folderColor } from "../../shared/format";
import { AgentLogo, ICON, Stroke } from "../../shared/ui/Icons";
import { LogText } from "../chat/InlineCode";
import { fileKind } from "../chat/fileKind";
import { highlightHtml } from "../chat/highlight";
import { Markdown } from "../chat/Markdown";
import { messageLevel, messagePoints, readMessage } from "../rage/heat";
import { LEVELS } from "../rage/rage";
import { PasteBox, Rounds } from "./JobCard";
import { approveTo, cardState, fileGroups, jobLabel, prLink, sendBackTo, type FloorJob } from "./line";

const DRAWER_FILE_KEY = "issue.md";

/** What's open on the page's right: one of the job's files, or a station's run as it happened. */
type Shown = { file: string } | { run: StationRun };

/** A station's run, read back from the service's record of it: its words and its tool calls. */
function RunLog({ run }: { run: StationRun }) {
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let text = "";
    const steps: string[] = [];
    setLines([]);
    setError(undefined);
    let live = true;
    const show = () => live && setLines([...steps, text].filter(Boolean));
    followJob(run.runId, 0, (event) => {
      if (event.type === "text") text += event.text;
      else if (event.type === "paragraph" && text) {
        steps.push(text);
        text = "";
      } else if (event.type === "tool") steps.push(`› ${event.name} ${event.detail}`);
      else if (event.type === "error") steps.push(`✕ ${event.message}`);
      show();
    })
      .then((how) => live && how === "unknown" && setError("The service has no record of this run any more."))
      .catch((e: unknown) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [run.runId]);
  return (
    <div className="fx-runlog mono">
      {lines.map((l, i) => (
        <p key={i} className={l.startsWith("›") ? "dim" : l.startsWith("✕") ? "bad" : ""}>
          {l.startsWith("›") ? <ToolLine line={l} /> : <LogText text={l} />}
        </p>
      ))}
      {!lines.length && !error && <p className="faint">Nothing yet.</p>}
      {error && <p className="faint">{error}</p>}
    </div>
  );
}

/** "› Read src/a.ts": the arrow quiet, the tool's name coloured, and its detail coloured like a log. */
function ToolLine({ line }: { line: string }) {
  const [, name = "", detail = ""] = /^›\s*(\S+)\s?(.*)$/s.exec(line) ?? [];
  return (
    <>
      <span className="faint">› </span>
      <span className="hljs-keyword">{name}</span> <LogText text={detail} />
    </>
  );
}

function FileView({ dir, file }: { dir: string; file: string }) {
  const [text, setText] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    setText(undefined);
    setError(undefined);
    factoryFile(dir, file)
      .then((t) => live && setText(t))
      .catch((e: unknown) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [dir, file]);
  if (error) return <ErrorNote className="small" lead={`Couldn't read ${file}`} text={error} />;
  if (text === undefined) return <Skeleton rows={6} label={`Reading ${file}`} widths={["55%", "90%", "80%", "95%", "70%", "40%"]} />;
  const kind = fileKind(file);
  // A file that isn't Markdown is code or data: show it as that, coloured by what it is.
  if (kind.lang && kind.lang !== "markdown") {
    return (
      <pre className="md-pre fx-code">
        <code className="hljs" dangerouslySetInnerHTML={{ __html: highlightHtml(text, kind.lang) }} />
      </pre>
    );
  }
  return <Markdown text={text} />;
}

/** "WAITING ON YOU": approve, send it back with a note (which takes the chat box's rage), or close. */
function Decision({ job, act, shake }: { job: FloorJob; act: (a: FactoryAct) => void; shake: () => void }) {
  const v = job.view;
  const [note, setNote] = useState<string>();
  const level = note ? messageLevel(messagePoints(readMessage(note, []))) : 0;
  const go = approveTo(v);
  const back = sendBackTo(v);
  const planWaits = v.job?.needs_human?.reason === "spec-approval";
  const state = cardState(v, false, undefined);
  const send = () => {
    if (!back || !note?.trim()) return;
    if (level >= 2) shake();
    act({ do: "goOn", job: v.dir, to: back, note });
  };
  return (
    <section className="fx-decide" aria-label="Waiting on you">
      <div className="row gap8">
        <span className="fx-decide-tag">WAITING ON YOU</span>
        <strong>{state.kind === "waiting" ? state.reason : "Needs you"}</strong>
      </div>
      {v.job?.needs_human?.note && <p className="small dim">{v.job.needs_human.note}</p>}
      {note !== undefined && (
        <textarea
          autoFocus
          className={`field fx-note lv${level}`}
          style={{ borderBottomColor: LEVELS[level].color }}
          placeholder="What's wrong with it? They'll read every word."
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
          }}
        />
      )}
      <div className="row gap8">
        {go && note === undefined && (
          <button type="button" className="btn-hot" onClick={() => act({ do: "goOn", job: v.dir, to: go })}>
            <Stroke d={ICON.tick} size={14} width={2.6} />
            {planWaits ? "Approve plan" : "Try again"}
          </button>
        )}
        {back &&
          (note === undefined ? (
            <button type="button" className="btn-line" onClick={() => setNote("")}>
              <Stroke d={ICON.back} size={14} width={2.4} />
              Send it back
            </button>
          ) : (
            <>
              <button type="button" className={`btn-hot fx-send lv${level}`} disabled={!note.trim()} style={{ background: LEVELS[level].color }} onClick={send}>
                <Stroke d={ICON.back} size={14} width={2.4} />
                {level >= 2 ? "SEND IT BACK" : "Send it back"}
              </button>
              <button type="button" className="btn-line" onClick={() => setNote(undefined)}>
                Cancel
              </button>
            </>
          ))}
        <span className="grow" />
        <button type="button" className="btn-line quiet" onClick={() => act({ do: "goOn", job: v.dir, to: "done" })}>
          <Stroke d={ICON.close} size={13} width={2.4} />
          Close job
        </button>
      </div>
    </section>
  );
}

/** A job's details over the floor: the decision if it waits, its stations' runs, and its files. */
export function JobDrawer({ job, act, onClose, shake }: { job: FloorJob; act: (a: FactoryAct) => void; onClose: () => void; shake: () => void }) {
  const v = job.view;
  const j = v.job;
  const groups = useMemo(() => fileGroups(j?.files ?? []), [j?.files]);
  const [shown, setShown] = useState<Shown>({ file: DRAWER_FILE_KEY });
  const box = useRef<HTMLDivElement>(null);
  const state = cardState(v, false, undefined);
  const runs = [...v.notes.runs].reverse();
  const link = prLink(job.repo, j?.pr ?? null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);
  useEffect(() => box.current?.focus(), []);
  return (
    <div className="fx-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside ref={box} tabIndex={-1} className="fx-drawer" role="dialog" aria-label={`${jobLabel(v)} details`}>
        <header className="fx-drawer-head">
          <div className="row gap8">
            <button type="button" className="fx-back-btn" aria-label="Back to the factory" title="Back to the factory (Esc)" onClick={onClose}>
              <Stroke d={ICON.left} size={15} width={2.4} />
              Factory
            </button>
            <span className="mono fx-id">{jobLabel(v)}</span>
            <span className="fx-repo">
              <i style={{ background: folderColor(job.repo.name) }} />
              {job.repo.name}
            </span>
            {j?.risk && j.risk !== "low" && <span className={`fx-risk risk-${j.risk === "high" ? "high" : "mid"}`}>{j.risk === "high" ? "High risk" : "Medium risk"}</span>}
            <span className="grow" />
            {link && j?.pr && (
              <a className="fx-pr mono" href={link} target="_blank" rel="noreferrer">
                PR #{j.pr} <Stroke d={ICON.out} size={10} width={2.4} />
              </a>
            )}
          </div>
          <h2 className="disp it fx-drawer-title">{j?.title ?? "A broken job"}</h2>
          {j?.ticket.url && (
            <a className="tiny dim" href={j.ticket.url} target="_blank" rel="noreferrer">
              {j.ticket.url}
            </a>
          )}
          <Rounds job={job} all />
        </header>
        {state.kind === "waiting" && <Decision key={v.dir} job={job} act={act} shake={shake} />}
        {state.kind === "unread" && (
          <section className="fx-decide">
            <PasteBox job={job} acts={{ act, open: () => undefined }} why={state.why} />
            <button type="button" className="btn-line quiet" onClick={() => act({ do: "goOn", job: v.dir, to: "done" })}>
              Close job
            </button>
          </section>
        )}
        {state.kind === "stalled" && (
          <section className="fx-decide stalled">
            <strong>STALLED</strong>
            <p className="mono small fx-why">
              <LogText text={state.why} />
            </p>
            <button type="button" className="btn-hot" onClick={() => act({ do: "retry", job: v.dir })}>
              <Stroke d={ICON.retry} size={14} width={2.4} />
              Try again
            </button>
          </section>
        )}
        <div className="fx-drawer-body">
          <nav className="fx-files scrolly" aria-label="The job's files">
            {groups.map((g) => (
              <div key={g.name}>
                <h3>{g.name}</h3>
                {g.files.map((f) => (
                  <button key={f} type="button" className={"file" in shown && shown.file === f ? "on" : ""} onClick={() => setShown({ file: f })}>
                    {f.replace(/^round-(\d+)\//, "R$1 · ")}
                  </button>
                ))}
              </div>
            ))}
            {runs.length > 0 && (
              <div>
                <h3>Stations</h3>
                {runs.map((r) => (
                  <button key={r.runId} type="button" className={"run" in shown && shown.run.runId === r.runId ? "on" : ""} onClick={() => setShown({ run: r })}>
                    <AgentLogo provider={r.provider} size={11} /> {r.label.replace(/^\S+\s/, "")}
                  </button>
                ))}
              </div>
            )}
          </nav>
          <div className="fx-file scrolly">
            <span className="mono tiny dim fx-file-name">{"file" in shown ? shown.file : `${shown.run.label} · as it ran`}</span>
            {"file" in shown ? groups.some((g) => g.files.includes(shown.file)) ? <FileView dir={v.dir} file={shown.file} /> : <p className="faint">The ticket hasn't been read yet.</p> : <RunLog run={shown.run} />}
          </div>
        </div>
      </aside>
    </div>
  );
}
