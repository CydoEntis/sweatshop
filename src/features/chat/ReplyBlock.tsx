import { ICON, Stroke } from "../../shared/ui/Icons";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { splitAsk } from "./ask";
import { elapsed, needsLook, pickUpWords, statusClass, statusWord, troubleLine } from "../crew/crew";
import { narrate, summaryOf } from "./replyShape";
import { firstLine, plural, shortPaths } from "../../shared/format";
import type { Helper, Project, Reply } from "../../shared/types";
import type { BotLook } from "../bots/bots";
import { ChangedFiles, LineCounts, totals } from "./Diff";
import { Markdown } from "./Markdown";
import { HelperFace, TaskTags } from "../crew/HelperBits";
import { LiveStatus } from "./LiveLine";
import { CompactNote, CompactReminder } from "../context/ContextMeter";

/** The last thing the foreman did, to show it is still moving: the tool and what it was pointed at. */
const lastStep = (m: Reply) => {
  const t = m.tools[m.tools.length - 1];
  return t ? `${t.name} ${firstLine(t.detail)}`.trim() : undefined;
};
import { crewWord, openSection, quoteOf, type Section } from "./chatText";
import {
  copyText,
  Face,
  MessageActions,
  QUOTE_ICON,
  Working,
  type Speaker,
} from "./MessageParts";
import { ErrorNote } from "../../shared/ui/ErrorNote";

/** The part of `el` the boss has selected, if they selected inside it. */
function selectedIn(el: HTMLElement | null): string {
  const sel = window.getSelection();
  if (
    !el ||
    !sel ||
    sel.isCollapsed ||
    !sel.anchorNode ||
    !el.contains(sel.anchorNode)
  )
    return "";
  return sel.toString();
}

/** The foreman's answer: the words first, then one quiet line that opens the details. */
export function ReplyBlock({
  m,
  project,
  accent,
  onOpenHelper,
  onDownload,
  onToast,
  onQuote,
  onCarryOn,
  face,
  heat,
  onCompact,
  onDismissRemind,
}: {
  m: Reply;
  project: Project;
  accent: string;
  onOpenHelper: (id: string) => void;
  onDownload: (top: string, path: string) => void;
  onToast: (text: string) => void;
  onQuote: (text: string) => void;
  /** Given when a restart or crash cut this reply off and nothing has come after it. */
  onCarryOn?: () => void;
  /** A bot chat's portrait, in place of the factory face. */
  face?: BotLook;
  /** How hot the floor is, 0 to 3: the factory face reddens with it. */
  heat: number;
  /** Given when the chat is nearly full: the note under the reply offers to compact it. */
  onCompact?: () => void;
  onDismissRemind?: () => void;
}) {
  const [picked, setPicked] = useState<Section | null>();
  const textBox = useRef<HTMLDivElement>(null);
  const live = !m.done;
  const speaker: Speaker = {
    provider: m.provider ?? project.provider,
    face,
    heat,
  };
  if (m.compact) {
    if (live) return <Working {...speaker} accent={accent} text="Compacting…" startedAt={m.startedAt} />;
    if (!m.compacted && !m.error) return null;
    return (
      <div className="reply">
        <Face {...speaker} />
        <div className="reply-body">
          {m.compacted && <CompactNote {...m.compacted} />}
          {m.error && <ErrorNote className="reply-error" text={m.error} />}
        </div>
      </div>
    );
  }
  if (m.handover)
    return live ? (
      <Working
        {...speaker}
        accent={accent}
        text="Writing a handover note for the next foreman…"
      />
    ) : null;
  if (live && !m.text && !m.crew.length && !m.tools.length)
    return <Working {...speaker} accent={accent} text="Reading your order…" startedAt={m.startedAt} />;

  // A question block shows as a picker over the message box; here only its question stays.
  const { text: words, ask } = splitAsk(m.text);
  const said = words.trim();
  // Once it is done, what came before the last tool call is progress notes and the rest is the answer.
  const shape = m.done ? narrate(m.text, m.marks) : { notes: [], answer: m.text };
  const notes = shape.notes.map((n) => splitAsk(n).text.trim()).filter(Boolean);
  const answer = notes.length ? splitAsk(shape.answer).text.trim() : said;
  const brief = m.done && !m.error ? summaryOf(answer) : undefined;
  const files = m.changed && !m.scrapped ? m.changed.files.length : 0;
  const open = openSection(picked, files);
  const actions = m.done && said && (
    <MessageActions
      items={[
        {
          label: "Copy",
          icon: ICON.copy,
          title: "Copy this reply as Markdown",
          run: () => copyText(said, onToast, "Reply"),
        },
        // A selection inside the reply quotes just that part.
        {
          label: "Quote",
          icon: QUOTE_ICON,
          title:
            "Quote this reply (or the part you selected) in the message box",
          run: () => onQuote(quoteOf(selectedIn(textBox.current) || words)),
        },
      ]}
    />
  );
  return (
    <div className="reply">
      <Face {...speaker} />
      <div className="reply-body">
        {(m.cut || m.scrapped || live) && (
          <div className="reply-head">
            {m.cut && <span className="pill warn">Cut off</span>}
            {onCarryOn && (
              <>
                <span className="small dim">
                  Sweatshop&apos;s background service stopped while this was running, so the work was cut off. Everything the agent committed is still on its branch.
                </span>
                <button
                  type="button"
                  className="pg-btn reply-carry"
                  onClick={onCarryOn}
                >
                  <Stroke d={ICON.play} size={11} />
                  Carry on
                </button>
              </>
            )}
            {m.scrapped && <span className="pill bad">Scrapped</span>}
            {live && <LiveStatus accent={accent} startedAt={m.startedAt} step={lastStep(m)} />}
          </div>
        )}
        {brief && (
          <div className="reply-brief">
            <span className="brief-tag">In short</span>
            <span>{brief}</span>
          </div>
        )}
        {answer && (
          <div className="reply-text" ref={textBox}>
            <Markdown text={answer} onCopied={onToast} />
          </div>
        )}
        {ask && (
          <div className="reply-asked">
            <span className="ask-tag">Asked</span>
            <span>{ask.question}</span>
          </div>
        )}
        {m.error && <ErrorNote className="reply-error" text={m.error} />}
        {m.compacted && <CompactNote {...m.compacted} />}
        {m.done && <CrewTrouble crew={m.crew} onQuote={onQuote} />}
        {m.done && m.crew.length > 0 && <CrewBrief crew={m.crew} endedAt={m.endedAt} />}
        {m.done && !m.error && m.crew.length === 0 && m.asked && (
          <div className="alone">
            Asked for {m.asked} employees. Hired nobody and did it alone.
          </div>
        )}
        <ReplyFoot
          m={m}
          notes={notes.length}
          live={live}
          files={files}
          open={open}
          actions={actions}
          onToggle={(s) => setPicked(open === s ? null : s)}
        />
        {open === "notes" && (
          <div className="reply-more reply-notes">
            {notes.map((n, i) => (
              <Markdown key={i} text={n} onCopied={onToast} />
            ))}
          </div>
        )}
        {open === "tools" && (
          <div className="reply-more mono tools-list">
            {m.tools.map((t, i) => (
              <span key={i} className="ellipsis">
                {shortPaths(t.detail, project.folder)}
              </span>
            ))}
          </div>
        )}
        {open === "crew" && !live && (
          <CrewRows
            crew={m.crew}
            project={project}
            accent={accent}
            onOpenHelper={onOpenHelper}
          />
        )}
        {open === "files" && m.changed && (
          <ChangedFiles
            changed={m.changed}
            project={project}
            onDownload={onDownload}
          />
        )}
        {onCompact && onDismissRemind && <CompactReminder onCompact={onCompact} onDismiss={onDismissRemind} />}
      </div>
    </div>
  );
}

function SectionButton({
  on,
  style,
  onClick,
  children,
}: {
  on: boolean;
  style?: CSSProperties;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={on ? "on" : ""}
      aria-expanded={on}
      onClick={onClick}
      style={style}
    >
      {children}
    </button>
  );
}

/** The quiet line under a reply: its crew, the files it changed, its tool calls, and Copy and Quote. */
function ReplyFoot({
  m,
  notes,
  live,
  files,
  open,
  actions,
  onToggle,
}: {
  m: Reply;
  notes: number;
  live: boolean;
  files: number;
  open?: Section;
  actions: ReactNode;
  onToggle: (s: Section) => void;
}) {
  const crew = m.crew;
  const showCrew = crew.length > 0 && !live;
  if (!notes && !m.tools.length && !showCrew && !files && !actions) return null;
  const failed =
    crew.some(needsLook) &&
    !crew.some((h) => h.status === "working");
  const sum = m.changed && totals(m.changed);
  return (
    <div className="reply-foot">
      {/* While the shift runs, the crew lives in the helpers bar on the message box. */}
      {showCrew && (
        <SectionButton
          on={open === "crew"}
          onClick={() => onToggle("crew")}
          style={failed ? { color: "#FF6B57" } : undefined}
        >
          {crewWord(crew)}
        </SectionButton>
      )}
      {files > 0 && (
        <SectionButton on={open === "files"} onClick={() => onToggle("files")}>
          {`${files}${m.changed?.more ? "+" : ""} file${files === 1 ? "" : "s"} changed`}
          {sum && (
            <>
              {" "}
              <LineCounts added={sum.added} removed={sum.removed} bar={false} />
            </>
          )}
        </SectionButton>
      )}
      {notes > 0 && (
        <SectionButton on={open === "notes"} onClick={() => onToggle("notes")}>
          Progress notes ({notes})
        </SectionButton>
      )}
      {m.tools.length > 0 && (
        <SectionButton on={open === "tools"} onClick={() => onToggle("tools")}>
          {plural(m.tools.length, "tool call")}
        </SectionButton>
      )}
      {actions}
    </div>
  );
}

/** Helpers that stopped or failed, said plainly under the reply, with the agent's own reason. */
function CrewTrouble({ crew, onQuote }: { crew: Helper[]; onQuote: (text: string) => void }) {
  const troubled = crew.filter(needsLook);
  if (!troubled.length) return null;
  return (
    <div className="reply-trouble" role="alert">
      {troubled.map((h) => (
        <div key={h.id} className="trouble-line">
          <span>{troubleLine(h)}</span>
          <button type="button" className="pg-btn" onClick={() => onQuote(pickUpWords(h))}>
            Ask the foreman
          </button>
        </div>
      ))}
    </div>
  );
}

/** What each helper did, one line apiece, right under the reply it worked on. */
function CrewBrief({ crew, endedAt }: { crew: Helper[]; endedAt?: number }) {
  return (
    <div className="crew-brief" aria-label="What the employees did">
      {crew.map((h) => (
        <div key={h.id} className="brief-row">
          <span className="dim ellipsis">{h.badge}</span>
          <span className="ellipsis">{firstLine(h.task)}</span>
          <span className={`brief-chip st-${statusClass(h)}`}>{statusWord(h)}</span>
          <span className="mono dim">{elapsed(h, endedAt ?? h.endedAt ?? h.startedAt)}</span>
        </div>
      ))}
    </div>
  );
}

function CrewRows({
  crew,
  project,
  accent,
  onOpenHelper,
}: {
  crew: Helper[];
  project: Project;
  accent: string;
  onOpenHelper: (id: string) => void;
}) {
  return (
    <div className="reply-more crew-rows">
      {crew.map((h) => (
        <button
          key={h.id}
          type="button"
          className="crew-row"
          onClick={() => onOpenHelper(h.id)}
          aria-label={`Employee ${h.badge}: ${h.task}, ${statusWord(h)}`}
          style={{ opacity: h.status === "slipped" ? 0.45 : 1 }}
        >
          <HelperFace h={h} rage={accent} />
          <span
            className="ellipsis"
            style={{
              textDecoration:
                h.status === "slipped" ? "line-through" : undefined,
            }}
          >
            {h.task}
            <TaskTags h={h} depts={project.depts} />
          </span>
          <span className="mono dim ellipsis">
            {h.result !== undefined
              ? firstLine(h.result)
              : h.action
                ? shortPaths(h.action, project.folder)
                : ""}
          </span>
          <span className={`mono when st-${statusClass(h)}`}>
            {statusWord(h)}
          </span>
        </button>
      ))}
    </div>
  );
}
