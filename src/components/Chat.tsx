import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { imagePreview } from "../lib/api";
import { STATUS_WORD } from "../lib/crew";
import { folderName, shortPaths, withCommas } from "../lib/format";
import { LEVELS } from "../lib/rage";
import { department } from "../lib/skills";
import type { Order, Project, Provider, Reply } from "../lib/types";
import { ForemanAvatar, HelperAvatar } from "./Icons";
import { helperTag } from "../lib/names";

/** A piece of a reply: plain text, inline code, bold, or a fenced code block. */
type RichPart = { kind: "text" | "code" | "bold" | "block"; text: string };

/** Just enough Markdown for chat replies; everything else stays plain text. */
export function richParts(text: string): RichPart[] {
  const parts: RichPart[] = [];
  text.split(/```/).forEach((chunk, i) => {
    if (i % 2 === 1) {
      // A fence's first line names the language; it isn't shown.
      parts.push({ kind: "block", text: chunk.replace(/^[^\n]*\n/, "").replace(/\n$/, "") });
      return;
    }
    for (const piece of chunk.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/)) {
      if (!piece) continue;
      if (piece.startsWith("`") && piece.endsWith("`") && piece.length > 2) parts.push({ kind: "code", text: piece.slice(1, -1) });
      else if (piece.startsWith("**") && piece.endsWith("**") && piece.length > 4) parts.push({ kind: "bold", text: piece.slice(2, -2) });
      else parts.push({ kind: "text", text: piece });
    }
  });
  return parts;
}

function Rich({ text }: { text: string }) {
  return (
    <>
      {richParts(text).map((p, i) =>
        p.kind === "block" ? (
          <pre key={i} className="mono code-block">
            {p.text}
          </pre>
        ) : p.kind === "code" ? (
          <code key={i} className="mono">
            {p.text}
          </code>
        ) : p.kind === "bold" ? (
          <b key={i}>{p.text}</b>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

const previews = new Map<string, Promise<string>>();
function Thumb({ path }: { path: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let live = true;
    if (!previews.has(path)) previews.set(path, imagePreview(path));
    previews.get(path)?.then(
      (u) => live && setUrl(u),
      () => previews.delete(path),
    );
    return () => {
      live = false;
    };
  }, [path]);
  return url ? <img src={url} alt={folderName(path)} /> : <span className="thumb-missing mono tiny">{folderName(path)}</span>;
}

function Dots({ color }: { color: string }) {
  return (
    <span className="dots">
      {[0, 1, 2].map((i) => (
        <span key={i} className="dot" style={{ background: color, animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  );
}

function OrderBubble({ m }: { m: Order }) {
  const [open, setOpen] = useState(false);
  const L = LEVELS[m.level];
  const swarm = m.mods.max ? 16 : m.mods.swarm;
  // The full story stays a hover away; the line itself is just the heat and the points.
  const detail = [
    m.model,
    m.mult > 1 && `×${m.mult} streak`,
    m.mods.mega && "mega cook",
    swarm >= 2 && `asked for ${swarm} helpers`,
    m.mods.cook && "unsupervised",
    m.mods.overtime && "overtime",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="order">
      <div className="bubble-me" style={{ opacity: m.scrapped ? 0.55 : 1 }}>
        {m.images.length > 0 && (
          <span className="order-imgs">
            {m.images.map((p) => (
              <Thumb key={p} path={p} />
            ))}
          </span>
        )}
        {m.words}
        {m.scrapped && <span className="scrapped">Changes scrapped</span>}
      </div>
      <div className="order-meta" title={detail || undefined}>
        <span style={{ color: L.color }} className="strong">
          {L.name} · +{withCommas(m.points)}
        </span>
        {m.added.length > 0 && (
          <button type="button" className="link" title="What Sweatshop added to your order" onClick={() => setOpen(!open)}>
            {open ? "hide" : `+${m.added.length} line${m.added.length === 1 ? "" : "s"}`}
          </button>
        )}
      </div>
      {open && (
        <div className="mono added">
          {m.added.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Files a shift changed. On another machine each one can be copied to this computer. */
function ChangedFiles({ changed, project, onDownload }: { changed: NonNullable<Reply["changed"]>; project: Project; onDownload: (top: string, path: string) => void }) {
  return (
    <div className="reply-more changed-list">
      {changed.files.map((f) => (
        <div key={f.path} className="changed-row">
          <span className={`mono small ellipsis grow${f.gone ? " gone" : ""}`} title={f.path}>
            {f.path}
          </span>
          {f.gone ? (
            <span className="tiny dim">deleted</span>
          ) : (
            project.machine && (
              <button type="button" className="link-btn small" title={`Copy ${f.path} to this computer`} onClick={() => onDownload(changed.top, f.path)}>
                Download
              </button>
            )
          )}
        </div>
      ))}
      {changed.more && <span className="tiny dim">Only the first {changed.files.length} are listed.</span>}
    </div>
  );
}

type Section = "tools" | "crew" | "files";

/** The foreman's answer: the words first, then one quiet line that opens the details. */
function ReplyBlock({ m, project, accent, onOpenHelper, onDownload }: { m: Reply; project: Project; accent: string; onOpenHelper: (id: string) => void; onDownload: (top: string, path: string) => void }) {
  const [open, setOpen] = useState<Section>();
  const live = !m.done;
  if (m.handover) {
    if (live) return <Working accent={accent} provider={m.provider ?? project.provider} text="Writing a handover note for the next foreman…" />;
    return null;
  }
  const crew = m.crew;
  const count = (s: string) => crew.filter((h) => h.status === s).length;
  const failed = count("failed");
  const working = count("working");
  const files = m.changed && !m.scrapped ? m.changed.files.length : 0;
  const alone = m.done && crew.length === 0 && m.asked;
  if (live && !m.text && !crew.length && !m.tools.length) return <Working accent={accent} provider={m.provider ?? project.provider} text="Reading your order…" />;
  const toggle = (s: Section) => setOpen(open === s ? undefined : s);
  const crewWord = `${crew.length} helper${crew.length === 1 ? "" : "s"}${working ? ` · ${working} working` : failed ? ` · ${failed} failed` : ""}`;
  return (
    <div className="reply" title={`Foreman ${m.who}`}>
      <ForemanAvatar provider={m.provider ?? project.provider} size={32} />
      <div className="reply-body">
        {(m.cut || m.scrapped || live) && (
          <div className="reply-head">
            {m.cut && <span className="pill warn">Cut off</span>}
            {m.scrapped && <span className="pill bad">Scrapped</span>}
            {live && <Dots color={accent} />}
          </div>
        )}
        {m.text && (
          <div className="reply-text">
            <Rich text={m.text.trim()} />
          </div>
        )}
        {m.error && <div className="reply-error mono">{m.error}</div>}
        {alone && <div className="alone">Asked for {m.asked} helpers. Hired nobody and did it alone.</div>}
        {(m.tools.length > 0 || crew.length > 0 || files > 0) && (
          <div className="reply-foot">
            {crew.length > 0 && (
              <button type="button" className={open === "crew" ? "on" : ""} aria-expanded={open === "crew"} onClick={() => toggle("crew")} style={failed && !working ? { color: "#FF6B57" } : undefined}>
                {crewWord}
              </button>
            )}
            {files > 0 && (
              <button type="button" className={open === "files" ? "on" : ""} aria-expanded={open === "files"} onClick={() => toggle("files")}>
                {files}
                {m.changed?.more ? "+" : ""} file{files === 1 ? "" : "s"} changed
              </button>
            )}
            {m.tools.length > 0 && (
              <button type="button" className={open === "tools" ? "on" : ""} aria-expanded={open === "tools"} onClick={() => toggle("tools")}>
                {m.tools.length} tool call{m.tools.length === 1 ? "" : "s"}
              </button>
            )}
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
        {open === "crew" && (
          <div className="reply-more crew-rows">
            {crew.map((h) => (
              <button key={h.id} type="button" className="crew-row" onClick={() => onOpenHelper(h.id)} aria-label={`Helper ${h.badge}: ${h.task}, ${STATUS_WORD[h.status]}`} style={{ opacity: h.status === "slipped" ? 0.45 : 1 }}>
                <span className="ico">
                  <HelperAvatar badge={h.badge} status={h.status} rage={accent} />
                </span>
                <span className="dim ellipsis">{helperTag(h.badge)}</span>
                <span className="ellipsis" style={{ textDecoration: h.status === "slipped" ? "line-through" : undefined }}>
                  {h.task}
                  {project.depts && <span className="dept">{department(h.task)}</span>}
                  {h.status === "promoted" && <span className="crown">Employee of the month</span>}
                </span>
                <span className="mono dim ellipsis">{h.result?.split("\n")[0] ?? (h.action ? shortPaths(h.action, project.folder) : "")}</span>
                <span className={`mono when st-${h.status}`}>{STATUS_WORD[h.status]}</span>
              </button>
            ))}
          </div>
        )}
        {open === "files" && m.changed && <ChangedFiles changed={m.changed} project={project} onDownload={onDownload} />}
      </div>
    </div>
  );
}

function Working({ accent, provider, text }: { accent: string; provider: Provider; text: string }) {
  return (
    <div className="working">
      <ForemanAvatar provider={provider} size={32} />
      <Dots color={accent} />
      {text}
    </div>
  );
}

/** The conversation with the foreman: orders, replies with their crews, and floor events. */
export const Chat = memo(function Chat({
  project,
  accent,
  shakeClass,
  bottomPad,
  onOpenHelper,
  onDownload,
}: {
  project: Project;
  accent: string;
  shakeClass: string;
  bottomPad: number;
  onOpenHelper: (id: string) => void;
  onDownload: (top: string, path: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const last = project.messages.at(-1);
  const lastSize = last?.kind === "reply" ? `${last.text.length}:${last.crew.length}:${last.done}` : "";
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [project.id, project.messages.length, lastSize, bottomPad]);

  return (
    <div
      className="scrolly convo"
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
    >
      <div className={`convo-inner ${shakeClass}`} style={{ paddingBottom: bottomPad }}>
        {project.messages.map((m) => (
          <div key={m.id} className="msgin msg">
            {m.kind === "sys" && (
              <div className="sys">
                <span />
                <span className="mono">{m.text}</span>
                <span />
              </div>
            )}
            {m.kind === "stopped" && (
              <div className="event-line" style={{ borderLeftColor: "#FFF8EE" }}>
                <span className="mono strong">Esc</span>
                <span>{m.text}</span>
              </div>
            )}
            {m.kind === "card" && (
              <div className="event-line" style={{ borderLeftColor: m.color }}>
                <span className="mono strong" style={{ color: m.color }}>
                  {m.title}
                </span>
                <span>{m.text}</span>
              </div>
            )}
            {m.kind === "slip" && (
              <div className="event-line" style={{ borderLeftColor: "#FF6B57" }}>
                <span className="strong" style={{ color: "#FF6B57" }}>
                  Fired
                </span>
                <span>
                  Foreman {m.who} got a pink slip and left · {m.at}
                </span>
              </div>
            )}
            {m.kind === "handover" && (
              <div className="handover">
                <div className="handover-head">
                  <span className="strong">{m.mode === "sent" ? `Handover note from Foreman ${m.from}` : `Foreman ${m.to} got the handover note`}</span>
                  <span className="mono dim">
                    {m.from} → {m.to}
                  </span>
                </div>
                <div className="handover-text">
                  <Rich text={m.text} />
                </div>
              </div>
            )}
            {m.kind === "order" && <OrderBubble m={m} />}
            {m.kind === "reply" && <ReplyBlock m={m} project={project} accent={accent} onOpenHelper={onOpenHelper} onDownload={onDownload} />}
          </div>
        ))}
        {project.messages.length === 0 && !project.fresh && <div className="dim centre">Give the foreman an order. They'll hire helpers, split the job, and work in parallel.</div>}
      </div>
    </div>
  );
});
