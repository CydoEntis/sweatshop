import { useEffect, useRef } from "react";
import { memoParts, richParts } from "../lib/memo";
import { LEVELS } from "../lib/rage";
import type { BossMessage, Message, Reply, SwarmMessage, ToolLine, Worker } from "../lib/types";
import { Avatar } from "./Art";

/** How close to the bottom (px) still counts as following the conversation. */
const FOLLOW_SLACK = 120;
const SUBAGENT_TOOLS = new Set(["Task", "Agent"]);

function RichText({ text }: { text: string }) {
  return (
    <div className="rich">
      {richParts(text).map((p, i) => {
        if (p.kind === "block") return <pre key={i}>{p.text}</pre>;
        if (p.kind === "code") return <code key={i}>{p.text}</code>;
        if (p.kind === "bold") return <strong key={i}>{p.text}</strong>;
        return <span key={i}>{p.text}</span>;
      })}
    </div>
  );
}

function ToolLog({ tools }: { tools: ToolLine[] }) {
  if (tools.length === 0) return null;
  const subagents = tools.filter((t) => SUBAGENT_TOOLS.has(t.name)).length;
  return (
    <details className="log">
      <summary>
        {tools.length} action{tools.length === 1 ? "" : "s"}
        {subagents > 0 && (
          <span className="log-swarm">
            {subagents} subagent{subagents === 1 ? "" : "s"} sent out
          </span>
        )}
      </summary>
      <ol>
        {tools.map((t, i) => (
          <li key={i} className={t.subagent ? "sub" : undefined}>
            <b>{t.name}</b> {t.detail}
          </li>
        ))}
      </ol>
    </details>
  );
}

function ReplyBody({ reply, who }: { reply: Reply; who: string }) {
  const empty = !reply.text.trim();
  return (
    <>
      <ToolLog tools={reply.tools} />
      {!empty && <RichText text={reply.text.trim()} />}
      {!reply.done && (
        <p className="busy-line">
          <span className="sweat" aria-hidden />
          {who} is on it
        </p>
      )}
      {reply.error && <p className="error">{reply.error}</p>}
      {reply.interrupted && <p className="cut">Cut off mid-sentence.</p>}
      {reply.done && empty && !reply.error && !reply.interrupted && <p className="quiet">Did the work, said nothing.</p>}
    </>
  );
}

function Boss({ message }: { message: BossMessage }) {
  const level = LEVELS[message.level] ?? LEVELS[0]!;
  return (
    <article className={`boss level-${message.level}`}>
      <div className="bubble">
        {memoParts(message.sent, message.original).map((part, i) => (
          <p key={i} className={part.kind}>
            {part.text}
          </p>
        ))}
      </div>
      <span className="boss-meta">You · {level.name.toLowerCase()}</span>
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
  const decided = message.promotedId !== undefined;
  return (
    <section className="swarm" aria-label="Swarm answers">
      <p className="swarm-head">
        {message.cards.length} temps answered.{" "}
        {decided ? "One got promoted, the rest got the bus home." : "Promote the best one."}
      </p>
      <div className="swarm-grid">
        {message.cards.map((card) => {
          const promoted = message.promotedId === card.id;
          return (
            <article key={card.id} className={`card${promoted ? " promoted" : ""}${decided && !promoted ? " gone" : ""}`}>
              <header>
                <span>Temp {Number(card.id) + 1}</span>
                {promoted && <span className="pill gold">Employee of the month</span>}
                {decided && !promoted && <span className="pill red">Fired</span>}
              </header>
              <ReplyBody reply={card} who={`Temp ${Number(card.id) + 1}`} />
              {canPromote && card.done && !card.error && !decided && (
                <button type="button" className="promote" onClick={() => onPromote(card.id)}>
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

type Props = { worker: Worker; onPromote: (replyId: string, cardId: string) => void };

function Item({ message, worker, onPromote }: { message: Message } & Props) {
  const who = `Worker ${worker.badge}`;
  switch (message.kind) {
    case "boss":
      return <Boss message={message} />;
    case "worker":
      return (
        <article className="reply">
          <Avatar provider={worker.provider} fired={worker.fired} size={30} />
          <div className="reply-body">
            <span className="reply-name">{who}</span>
            <ReplyBody reply={message} who={who} />
          </div>
        </article>
      );
    case "swarm":
      return <Swarm message={message} canPromote={!worker.fired} onPromote={(cardId) => onPromote(message.id, cardId)} />;
    case "notice":
      return <p className="notice">{message.text}</p>;
  }
}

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
      <div className="column">
        {worker.messages.filter((m) => m.kind !== "notice").length === 0 && (
          <div className="fresh">
            <Avatar provider={worker.provider} size={56} />
            <p className="fresh-title">Worker {worker.badge} just clocked in.</p>
            <p className="quiet">Give them their first order. Turn up the dial if they need motivating.</p>
          </div>
        )}
        {worker.messages.map((m) => (
          <Item key={m.id} message={m} worker={worker} onPromote={onPromote} />
        ))}
      </div>
    </div>
  );
}
