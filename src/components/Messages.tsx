import { useEffect, useRef } from "react";
import { memoParts, richParts } from "../lib/memo";
import { LEVELS } from "../lib/rage";
import type { BossMessage, ForemanMessage, Message, Project, ToolLine } from "../lib/types";
import { Avatar } from "./Art";

/** How close to the bottom (px) still counts as following the conversation. */
const FOLLOW_SLACK = 120;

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
  return (
    <details className="log">
      <summary>
        {tools.length} thing{tools.length === 1 ? "" : "s"} done by the foreman
      </summary>
      <ol>
        {tools.map((t, i) => (
          <li key={i}>{t.detail}</li>
        ))}
      </ol>
    </details>
  );
}

function CrewChip({ reply, shown, onShow }: { reply: ForemanMessage; shown: boolean; onShow: () => void }) {
  if (reply.crew.length === 0) return null;
  const working = reply.crew.filter((e) => e.status === "working").length;
  const done = reply.crew.filter((e) => e.status === "done").length;
  return (
    <button type="button" className={`crew-chip${shown ? " on" : ""}`} onClick={onShow} aria-pressed={shown}>
      <b>Hired {reply.crew.length}</b>
      {working > 0 ? `${working} working` : `${done} finished`}
    </button>
  );
}

function Foreman({ reply, project, shownCrew, onShowCrew }: { reply: ForemanMessage } & Omit<Props, "project"> & { project: Project }) {
  const who = `Foreman ${reply.foremanBadge}`;
  const current = project.foreman?.badge === reply.foremanBadge;
  const empty = !reply.text.trim();
  return (
    <article className="reply">
      <Avatar provider={project.provider} fired={!current} size={30} />
      <div className="reply-body">
        <span className="reply-name">
          {who}
          <CrewChip reply={reply} shown={shownCrew === reply.id} onShow={() => onShowCrew(reply.id)} />
        </span>
        <ToolLog tools={reply.tools} />
        {!empty && <RichText text={reply.text.trim()} />}
        {!reply.done && (
          <p className="busy-line">
            <span className="sweat" aria-hidden />
            {reply.crew.some((e) => e.status === "working") ? `${who} is bossing the crew around` : `${who} is on it`}
          </p>
        )}
        {reply.error && <p className="error">{reply.error}</p>}
        {reply.interrupted && <p className="cut">Cut off mid-sentence.</p>}
        {reply.done && empty && !reply.error && !reply.interrupted && <p className="quiet">Did the work, said nothing.</p>}
      </div>
    </article>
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

type Props = {
  project: Project;
  /** The reply whose crew the crew panel shows. */
  shownCrew?: string;
  onShowCrew: (replyId: string) => void;
};

function Item({ message, ...props }: { message: Message } & Props) {
  switch (message.kind) {
    case "boss":
      return <Boss message={message} />;
    case "foreman":
      return <Foreman reply={message} {...props} />;
    case "notice":
      return <p className="notice">{message.text}</p>;
  }
}

export function Messages(props: Props) {
  const { project } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [project.messages]);

  useEffect(() => {
    following.current = true;
  }, [project.id]);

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
        {!project.messages.some((m) => m.kind === "boss") && project.foreman && (
          <div className="fresh">
            <Avatar provider={project.provider} size={56} />
            <p className="fresh-title">Foreman {project.foreman.badge} is on the floor.</p>
            <p className="quiet">
              You yell at the foreman. The foreman hires the crew. Turn on Swarm to make them hire a whole team.
            </p>
          </div>
        )}
        {project.messages.map((m) => (
          <Item key={m.id} message={m} {...props} />
        ))}
      </div>
    </div>
  );
}
