import { useEffect, useRef } from "react";
import { LEVELS } from "../lib/rage";
import type { BossMessage, Message, Reply, SwarmMessage, ToolLine, Worker } from "../lib/types";

/** How close to the bottom (px) still counts as following the conversation. */
const FOLLOW_SLACK = 120;

function ToolLog({ tools }: { tools: ToolLine[] }) {
  if (tools.length === 0) return null;
  const subagents = tools.filter((t) => t.name === "Task" || t.name === "Agent").length;
  return (
    <details className="tool-log">
      <summary>
        Work log: {tools.length} action{tools.length === 1 ? "" : "s"}
        {subagents > 0 && ` · ${subagents} subagent${subagents === 1 ? "" : "s"} dispatched`}
      </summary>
      <ol>
        {tools.map((t, i) => (
          <li key={i} className={t.subagent ? "sub" : undefined}>
            <span className="tool-name">{t.name}</span>
            {t.detail && <span className="tool-detail">{t.detail}</span>}
          </li>
        ))}
      </ol>
    </details>
  );
}

function ReplyBody({ reply }: { reply: Reply }) {
  const empty = !reply.text.trim();
  return (
    <>
      <ToolLog tools={reply.tools} />
      {!empty && <div className="reply-text">{reply.text.trim()}</div>}
      {!reply.done && <div className="working-dots" aria-label="Working">Working</div>}
      {reply.error && <div className="reply-error">{reply.error}</div>}
      {reply.interrupted && <div className="stamp cut">CUT OFF</div>}
      {reply.done && empty && !reply.error && !reply.interrupted && <div className="muted small">(no words, just work)</div>}
    </>
  );
}

function Boss({ message }: { message: BossMessage }) {
  const level = LEVELS[message.level];
  return (
    <article className={`memo level-${message.level}`}>
      <header>
        FROM: THE BOSS <span className="memo-level">{level?.name}</span>
      </header>
      <div className="memo-body">{message.sent}</div>
      {message.sent !== message.original.trim() && (
        <details className="memo-original">
          <summary>What you actually typed</summary>
          <div>{message.original}</div>
        </details>
      )}
    </article>
  );
}

function Swarm({
  message,
  canPromote,
  onPromote,
}: {
  message: SwarmMessage;
  canPromote: boolean;
  onPromote: (cardId: string) => void;
}) {
  return (
    <section className="swarm" aria-label="Swarm answers">
      <header className="swarm-head">SWARM ×{message.cards.length}: promote the best, the rest get the bus home</header>
      <div className="swarm-grid">
        {message.cards.map((card) => {
          const promoted = message.promotedId === card.id;
          const dimmed = message.promotedId !== undefined && !promoted;
          return (
            <article key={card.id} className={`swarm-card${promoted ? " promoted" : ""}${dimmed ? " dimmed" : ""}`}>
              <header>
                Temp #{Number(card.id) + 1}
                {promoted && <span className="ribbon">EMPLOYEE OF THE MONTH</span>}
                {dimmed && <span className="ribbon fired">FIRED</span>}
              </header>
              <ReplyBody reply={card} />
              {canPromote && card.done && !card.error && message.promotedId === undefined && (
                <button type="button" className="btn small" onClick={() => onPromote(card.id)}>
                  Promote
                </button>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Item({ message, worker, onPromote }: { message: Message; worker: Worker; onPromote: Props["onPromote"] }) {
  switch (message.kind) {
    case "boss":
      return <Boss message={message} />;
    case "worker":
      return (
        <article className="sheet">
          <header>WORKER #{worker.badge}</header>
          <ReplyBody reply={message} />
        </article>
      );
    case "swarm":
      return <Swarm message={message} canPromote={!worker.fired} onPromote={(cardId) => onPromote(message.id, cardId)} />;
    case "notice":
      return <div className="notice">{message.text}</div>;
  }
}

type Props = { worker: Worker; onPromote: (replyId: string, cardId: string) => void };

export function Messages({ worker, onPromote }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [worker.messages]);

  useEffect(() => {
    following.current = true;
  }, [worker.id]);

  return (
    <div
      className="messages"
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget;
        following.current = el.scrollHeight - el.scrollTop - el.clientHeight < FOLLOW_SLACK;
      }}
    >
      {worker.messages.length === 0 && (
        <div className="empty-floor">
          <p className="stencil">Fresh hire.</p>
          <p className="muted">Give Worker #{worker.badge} their first order.</p>
        </div>
      )}
      {worker.messages.map((m) => (
        <Item key={m.id} message={m} worker={worker} onPromote={onPromote} />
      ))}
    </div>
  );
}
