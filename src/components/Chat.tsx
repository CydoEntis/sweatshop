import { splitAsk } from "../lib/ask";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { imagePreview } from "../lib/api";
import { STATUS_WORD } from "../lib/crew";
import { folderName, shortPaths, withCommas } from "../lib/format";
import { LEVELS } from "../lib/rage";
import { department } from "../lib/skills";
import type { Order, Project, Provider, Reply } from "../lib/types";
import { BotPortrait } from "./BotPortrait";
import { ForemanAvatar, HelperAvatar, ICON, Stroke } from "./Icons";
import { skillsOf, TAG_COLOR, type Bot, type BotLook } from "../lib/bots";
import { Markdown } from "./Markdown";
import { helperTag } from "../lib/names";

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

/** Turns text into a Markdown quote, each line marked, for the message box. */
const quoteOf = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((line) => (line.trim() ? `> ${line}` : ">"))
    .join("\n");

/** The part of `el` the boss has selected, if they selected inside it. */
function selectedIn(el: HTMLElement | null): string {
  const sel = window.getSelection();
  if (!el || !sel || sel.isCollapsed || !sel.anchorNode || !el.contains(sel.anchorNode)) return "";
  return sel.toString();
}

/** Copy and Quote, or Copy and Edit, shown while the pointer is over a message. */
function MessageActions({ items }: { items: { label: string; title: string; run: () => void }[] }) {
  return (
    <span className="msg-acts">
      {items.map((a) => (
        <button key={a.label} type="button" title={a.title} onClick={a.run}>
          {a.label}
        </button>
      ))}
    </span>
  );
}

const copyText = (text: string, onToast: (t: string) => void, what: string) =>
  void navigator.clipboard.writeText(text).then(
    () => onToast(`${what} copied`),
    () => onToast(`Couldn't copy the ${what.toLowerCase()}`),
  );

function OrderBubble({ m, onEdit, onToast }: { m: Order; onEdit: (text: string) => void; onToast: (text: string) => void }) {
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
      <span className="order-line">
        <MessageActions
          items={[
            { label: "Copy", title: "Copy this order", run: () => copyText(m.words, onToast, "Order") },
            { label: "Edit", title: "Put this order back in the box to change and send again", run: () => onEdit(m.words) },
          ]}
        />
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
      </span>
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
function ReplyBlock({
  m,
  project,
  accent,
  onOpenHelper,
  onDownload,
  onToast,
  onQuote,
  face,
  heat,
}: {
  m: Reply;
  project: Project;
  accent: string;
  onOpenHelper: (id: string) => void;
  onDownload: (top: string, path: string) => void;
  onToast: (text: string) => void;
  onQuote: (text: string) => void;
  /** A bot chat's portrait, in place of the factory face. */
  face?: BotLook;
  /** How hot the floor is, 0 to 3: the factory face reddens with it. */
  heat: number;
}) {
  const [open, setOpen] = useState<Section>();
  const textBox = useRef<HTMLDivElement>(null);
  const live = !m.done;
  // A question block shows as a picker over the message box; here only its question stays.
  const { text: words, ask } = splitAsk(m.text);
  if (m.handover) {
    if (live) return <Working accent={accent} provider={m.provider ?? project.provider} face={face} heat={heat} text="Writing a handover note for the next foreman…" />;
    return null;
  }
  const crew = m.crew;
  const count = (s: string) => crew.filter((h) => h.status === s).length;
  const failed = count("failed");
  const working = count("working");
  const files = m.changed && !m.scrapped ? m.changed.files.length : 0;
  const alone = m.done && crew.length === 0 && m.asked;
  if (live && !m.text && !crew.length && !m.tools.length) return <Working accent={accent} provider={m.provider ?? project.provider} face={face} heat={heat} text="Reading your order…" />;
  const toggle = (s: Section) => setOpen(open === s ? undefined : s);
  const crewWord = `${crew.length} ${crew.some((h) => h.look) ? "bot" : "helper"}${crew.length === 1 ? "" : "s"}${working ? ` · ${working} working` : failed ? ` · ${failed} failed` : ""}`;
  return (
    <div className="reply">
      {m.done && words.trim() && (
        <MessageActions
          items={[
            { label: "Copy", title: "Copy this reply as Markdown", run: () => copyText(words.trim(), onToast, "Reply") },
            // A selection inside the reply quotes just that part.
            { label: "Quote", title: "Quote this reply (or the part you selected) in the message box", run: () => onQuote(quoteOf(selectedIn(textBox.current) || words)) },
          ]}
        />
      )}
      <Face provider={m.provider ?? project.provider} face={face} heat={heat} />
      <div className="reply-body">
        {(m.cut || m.scrapped || live) && (
          <div className="reply-head">
            {m.cut && <span className="pill warn">Cut off</span>}
            {m.scrapped && <span className="pill bad">Scrapped</span>}
            {live && <Dots color={accent} />}
          </div>
        )}
        {words.trim() && (
          <div className="reply-text" ref={textBox}>
            <Markdown text={words.trim()} onCopied={onToast} />
          </div>
        )}
        {ask && (
          <div className="reply-asked">
            <span className="ask-tag">Asked</span>
            <span>{ask.question}</span>
          </div>
        )}
        {m.error && <div className="reply-error mono">{m.error}</div>}
        {alone && <div className="alone">Asked for {m.asked} helpers. Hired nobody and did it alone.</div>}
        {(m.tools.length > 0 || (crew.length > 0 && !live) || files > 0) && (
          <div className="reply-foot">
            {/* While the shift runs, the crew lives in the helpers bar on the message box. */}
            {crew.length > 0 && !live && (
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
        {open === "crew" && !live && (
          <div className="reply-more crew-rows">
            {crew.map((h) => (
              <button key={h.id} type="button" className="crew-row" onClick={() => onOpenHelper(h.id)} aria-label={`Helper ${h.badge}: ${h.task}, ${STATUS_WORD[h.status]}`} style={{ opacity: h.status === "slipped" ? 0.45 : 1 }}>
                <span className="ico">
                  <HelperAvatar badge={h.badge} status={h.status} rage={accent} look={h.look} />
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

/** Who's talking: the bot's portrait in a bot chat, otherwise the factory face. */
function Face({ provider, face, heat }: { provider: Provider; face?: BotLook; heat: number }) {
  return face ? (
    <span className="avatar foreman" style={{ width: 32, height: 32 }} aria-hidden>
      <BotPortrait look={face} size={32} />
    </span>
  ) : (
    <ForemanAvatar provider={provider} size={32} heat={heat} />
  );
}

function Working({ accent, provider, face, heat, text }: { accent: string; provider: Provider; face?: BotLook; heat: number; text: string }) {
  return (
    <div className="working">
      <Face provider={provider} face={face} heat={heat} />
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
  stopAbove,
  onOpenHelper,
  onDownload,
  onToast,
  onQuote,
  onEdit,
  face,
  bot,
  heat,
}: {
  project: Project;
  accent: string;
  shakeClass: string;
  /** Pixels at the bottom the message box covers: the chat ends above them, never under the box. */
  stopAbove: number;
  onOpenHelper: (id: string) => void;
  onDownload: (top: string, path: string) => void;
  onToast: (text: string) => void;
  /** Puts a quote of a reply in the message box. */
  onQuote: (text: string) => void;
  /** Puts an order's words back in the message box, to change and send again. */
  onEdit: (text: string) => void;
  /** A bot chat's portrait, in place of the factory face. */
  face?: BotLook;
  /** The bot this chat is with: the chat opens with them saying hello. */
  bot?: Bot;
  /** How hot the floor is, 0 to 3: the factory face reddens with it. */
  heat: number;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // Following the newest text until the boss scrolls up; back at the bottom, it follows again.
  const stick = useRef(true);
  const lastTop = useRef(0);
  const [away, setAway] = useState(false);
  const [missed, setMissed] = useState(false);
  const last = project.messages.at(-1);
  const lastSize = last?.kind === "reply" ? `${last.text.length}:${last.crew.length}:${last.done}` : "";
  const follow = (on: boolean) => {
    stick.current = on;
    setAway(!on);
    if (on) setMissed(false);
  };
  const toBottom = (smooth: boolean) => {
    const el = scroller.current;
    if (!el) return;
    follow(true);
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };
  useLayoutEffect(() => {
    follow(true);
  }, [project.id]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (stick.current) el.scrollTop = lastTop.current = el.scrollHeight;
    else setMissed(true);
  }, [project.id, project.messages.length, lastSize, stopAbove]);

  return (
    <>
      <div
        className="scrolly convo"
        ref={scroller}
        style={{ marginBottom: stopAbove }}
        onScroll={(e) => {
          const el = e.currentTarget;
          const fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
          // Any move up stops following at once. Waiting for a distance from the bottom let the next
          // streamed words snap a smooth scroll back down before it got far enough.
          if (el.scrollTop < lastTop.current - 1 && fromBottom > NEAR_BOTTOM) {
            if (stick.current) follow(false);
          } else if (fromBottom <= NEAR_BOTTOM && !stick.current) follow(true);
          lastTop.current = el.scrollTop;
        }}
      >
        <div className={`convo-inner ${shakeClass}`}>
          {bot && <BotHello bot={bot} />}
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
                    The foreman got a pink slip and left · {m.at}
                  </span>
                </div>
              )}
              {m.kind === "handover" && (
                <div className="handover">
                  <div className="handover-head">
                    <span className="strong">{m.mode === "sent" ? "Handover note from the old foreman" : "The new foreman got the handover note"}</span>
                  </div>
                  <div className="handover-text">
                    <Markdown text={m.text} onCopied={onToast} />
                  </div>
                </div>
              )}
              {m.kind === "order" && <OrderBubble m={m} onEdit={onEdit} onToast={onToast} />}
              {m.kind === "reply" && <ReplyBlock m={m} project={project} accent={accent} onOpenHelper={onOpenHelper} onDownload={onDownload} onToast={onToast} onQuote={onQuote} face={face} heat={heat} />}
            </div>
          ))}
          {project.messages.length === 0 && !project.fresh && <div className="dim centre">Give the foreman an order. They'll hire helpers, split the job, and work in parallel.</div>}
        </div>
      </div>
      {away && (
        <button type="button" className={`to-latest${missed ? " missed" : ""}`} style={{ bottom: stopAbove + TO_LATEST_GAP }} onClick={() => toBottom(true)}>
          <Stroke d={ICON.down} size={13} width={2.4} />
          {missed ? "New messages" : "Back to the latest"}
        </button>
      )}
    </>
  );
});

/** How close to the bottom counts as at it, in pixels. */
const NEAR_BOTTOM = 6;
/** The jump-down button's distance above the message box. */
const TO_LATEST_GAP = 14;

/** The start of every chat with a bot: who they are, what they're good at, and their hello. */
function BotHello({ bot }: { bot: Bot }) {
  const skills = skillsOf(bot);
  return (
    <div className="bot-hello msgin">
      <BotPortrait look={bot.look} size={112} />
      <div className="col gap6 bot-hello-text">
        <span className="row gap8">
          <span className="disp it bot-hello-name">{bot.name}</span>
          <span className="small" style={{ color: TAG_COLOR[bot.tag] }}>
            {bot.tag}
          </span>
        </span>
        <span className="dim">{bot.line}</span>
        <span className="bot-hello-good">
          {skills.good.map((g) => (
            <span key={g} className="bot-hello-chip">
              {g}
            </span>
          ))}
        </span>
        <p className="bot-hello-say">{bot.lines.hired}</p>
        <span className="tiny dim2">Ask {bot.name} anything. They remember your chats, and you can put them on a project's crew from the Break Room.</span>
      </div>
    </div>
  );
}
