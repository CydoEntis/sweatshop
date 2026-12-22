import {
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type UIEvent,
} from "react";
import type { Message, Project } from "../../shared/types";
import { ICON, Stroke } from "../../shared/ui/Icons";
import type { Bot, BotLook } from "../bots/bots";
import { BotHello } from "./BotHello";
import { Markdown } from "./Markdown";
import { OrderBubble } from "./OrderBubble";
import { meterFor, shouldRemind } from "../context/context";
import { ReplyBlock } from "./ReplyBlock";
import { sameRow } from "./rows";

/** How close to the bottom counts as at it, in pixels. */
const NEAR_BOTTOM = 6;
/** A chat opens on its newest messages; older ones are drawn as the boss scrolls up to them. */
const FIRST_ROWS = 60;
const MORE_ROWS = 40;
/** How far from the top, in pixels, the next older messages are drawn. */
const LOAD_AHEAD = 1200;
/** The jump-down button's distance above the message box. */
const TO_LATEST_GAP = 14;

type Props = {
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
  /** Tells the foreman to carry on with an order a restart or crash cut off. */
  onCarryOn: () => void;
  /** A bot chat's portrait, in place of the factory face. */
  face?: BotLook;
  /** The bot this chat is with: the chat opens with them saying hello. */
  bot?: Bot;
  /** How hot the floor is, 0 to 3: the factory face reddens with it. */
  heat: number;
  /** A reply that ends with the chat this full (percent) gets a note offering to compact; 0 never. */
  remindAt: number;
  onCompact: () => void;
  onDismissRemind: (replyId: string) => void;
};

/** The conversation with the foreman: orders, replies with their crews, and floor events. */
export const Chat = memo(function Chat({
  project,
  shakeClass,
  stopAbove,
  bot,
  remindAt,
  ...rest
}: Props) {
  const remindId = reminderFor(project, remindAt);
  const { scroller, away, missed, toBottom, onScroll, from } = useFollowLatest(
    project,
    stopAbove,
  );
  return (
    <>
      <div
        className="scrolly convo"
        ref={scroller}
        style={{ marginBottom: stopAbove }}
        onScroll={onScroll}
      >
        <div className={`convo-inner ${shakeClass}`}>
          {bot && project.messages.length === 0 && (
            <BotHello bot={bot} provider={project.provider} />
          )}
          {project.messages.slice(from).map((m, i, shown) => (
            <MessageRow
              key={m.id}
              m={m}
              project={project}
              last={i === shown.length - 1}
              remind={m.id === remindId}
              {...rest}
            />
          ))}
          {project.messages.length === 0 && !project.fresh && (
            <div className="dim centre">
              Give the foreman an order. They'll hire employees, split the job,
              and work in parallel.
            </div>
          )}
        </div>
      </div>
      {away && (
        <button
          type="button"
          className={`to-latest${missed ? " missed" : ""}`}
          style={{ bottom: stopAbove + TO_LATEST_GAP }}
          onClick={() => toBottom(true)}
        >
          <Stroke d={ICON.down} size={13} width={2.4} />
          {missed ? "New messages" : "Back to the latest"}
        </button>
      )}
    </>
  );
});

/**
 * Follows the newest text until the boss scrolls up; back at the bottom, it follows again.
 * `missed` is new text arriving while the boss reads further up.
 */
function useFollowLatest(project: Project, stopAbove: number) {
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastTop = useRef(0);
  const [away, setAway] = useState(false);
  const [missed, setMissed] = useState(false);
  const [window_, setWindow] = useState({ id: project.id, from: firstShown(project) });
  if (window_.id !== project.id) setWindow({ id: project.id, from: firstShown(project) });
  const from = window_.id === project.id ? Math.min(window_.from, project.messages.length) : firstShown(project);
  const heightBefore = useRef(0);
  const last = project.messages.at(-1);
  const lastSize =
    last?.kind === "reply"
      ? `${last.text.length}:${last.crew.length}:${last.done}`
      : "";
  const follow = (on: boolean) => {
    stick.current = on;
    setAway(!on);
    if (on) setMissed(false);
  };
  // Where it really ended up, not the height asked for: a higher number would make the scroll event
  // that follows look like the boss scrolling up, if more text arrived in between.
  const pin = () => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    lastTop.current = el.scrollTop;
  };
  const toBottom = (smooth: boolean) => {
    const el = scroller.current;
    if (!el) return;
    follow(true);
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };
  // Opening a chat, or sending something in it, goes to the bottom wherever the boss had scrolled.
  const lastOrderId = project.messages.findLast((m) => m.kind === "order")?.id;
  useLayoutEffect(() => {
    follow(true);
    pin();
    // The box shrinks once its words are sent and the reply starts below the order, a frame or two
    // later: pin again then, so the order never ends up under the box.
    let frames = 3;
    let id = 0;
    const again = () => {
      if (stick.current) pin();
      if (--frames > 0) id = requestAnimationFrame(again);
    };
    id = requestAnimationFrame(again);
    return () => cancelAnimationFrame(id);
  }, [project.id, lastOrderId]);
  useLayoutEffect(() => {
    if (stick.current) pin();
    else setMissed(true);
  }, [project.id, project.messages.length, lastSize, stopAbove]);
  // Text isn't all that grows: crew rows, changed files, pictures and code all make the chat taller.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el?.firstElementChild) return;
    const watch = new ResizeObserver(() => stick.current && pin());
    watch.observe(el);
    watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, []);
  const showOlder = useCallback(() => {
    const el = scroller.current;
    if (!el || from === 0 || el.scrollTop >= LOAD_AHEAD) return;
    heightBefore.current = el.scrollHeight;
    setWindow({ id: project.id, from: Math.max(0, from - MORE_ROWS) });
  }, [from, project.id]);
  // The older messages go in above, so what is on screen is moved down by exactly their height.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (heightBefore.current && !stick.current) {
      el.scrollTop += el.scrollHeight - heightBefore.current;
      lastTop.current = el.scrollTop;
    }
    heightBefore.current = 0;
    showOlder();
  }, [from, showOlder]);
  const onScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    showOlder();
    const fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    // Any move up stops following at once. Waiting for a distance from the bottom let the next
    // streamed words snap a smooth scroll back down before it got far enough.
    if (el.scrollTop < lastTop.current - 1 && fromBottom > NEAR_BOTTOM) {
      if (stick.current) follow(false);
    } else if (fromBottom <= NEAR_BOTTOM && !stick.current) follow(true);
    lastTop.current = el.scrollTop;
  };
  return { scroller, away, missed, toBottom, onScroll, from };
}

const firstShown = (project: Project) => Math.max(0, project.messages.length - FIRST_ROWS);

type RowProps = { m: Message; last: boolean; remind: boolean } & Omit<
  Props,
  "shakeClass" | "stopAbove" | "bot" | "remindAt"
>;

/** The reply to put the "nearly full" note under: the newest one, once it is done and the chat is that full. */
function reminderFor(project: Project, remindAt: number): string | undefined {
  const last = project.messages.at(-1);
  const meter = meterFor(project);
  if (last?.kind !== "reply" || !last.done || last.compact || last.cut || !meter) return undefined;
  return shouldRemind(meter.percent, remindAt) && project.remindedAt !== last.id ? last.id : undefined;
}

/** One message in the chat; redrawn only when it, or something it shows, changed. */
const MessageRow = memo(function MessageRow(props: RowProps) {
  return (
    <div className="msgin msg">
      <MessageView {...props} />
    </div>
  );
}, sameRow);

function MessageView({
  m,
  project,
  last,
  accent,
  onOpenHelper,
  onDownload,
  onToast,
  onQuote,
  onEdit,
  onCarryOn,
  face,
  heat,
  remind,
  onCompact,
  onDismissRemind,
}: { m: Message; last: boolean; remind: boolean } & Omit<
  Props,
  "shakeClass" | "stopAbove" | "bot" | "remindAt"
>) {
  switch (m.kind) {
    case "sys":
      return (
        <div className="sys">
          <span />
          <span className="mono">{m.text}</span>
          <span />
        </div>
      );
    case "stopped":
      return (
        <EventLine color="#FFF8EE">
          <span className="mono strong">Esc</span>
          <span>{m.text}</span>
        </EventLine>
      );
    case "card":
      return (
        <EventLine color={m.color}>
          <span className="mono strong" style={{ color: m.color }}>
            {m.title}
          </span>
          <span>{m.text}</span>
        </EventLine>
      );
    case "slip":
      return (
        <EventLine color="#FF6B57">
          <span className="strong" style={{ color: "#FF6B57" }}>
            Fired
          </span>
          <span>The foreman got a pink slip and left · {m.at}</span>
        </EventLine>
      );
    case "handover":
      return (
        <div className="handover">
          <div className="handover-head">
            <span className="strong">
              {m.mode === "sent"
                ? "Handover note from the old foreman"
                : "The new foreman got the handover note"}
            </span>
          </div>
          <div className="handover-text">
            <Markdown text={m.text} onCopied={onToast} />
          </div>
        </div>
      );
    case "order":
      return <OrderBubble m={m} onEdit={onEdit} onToast={onToast} />;
    case "reply":
      return (
        <ReplyBlock
          m={m}
          project={project}
          accent={accent}
          onOpenHelper={onOpenHelper}
          onDownload={onDownload}
          onToast={onToast}
          onQuote={onQuote}
          // Only the newest reply: once anything follows it, carrying on would answer the wrong thing.
          onCarryOn={last && m.lost ? onCarryOn : undefined}
          face={face}
          heat={heat}
          onCompact={remind ? onCompact : undefined}
          onDismissRemind={remind ? () => onDismissRemind(m.id) : undefined}
        />
      );
  }
}

function EventLine({
  color,
  children,
}: {
  color: string;
  children: ReactNode;
}) {
  return (
    <div className="event-line" style={{ borderLeftColor: color }}>
      {children}
    </div>
  );
}
