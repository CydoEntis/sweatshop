import { Markdown } from "../chat/Markdown";
import { Skeleton } from "../../shared/ui/Skeleton";
import { ErrorNote } from "../../shared/ui/ErrorNote";

/** A side question (/btw) and its answer, shown over the box; it never joins the chat. */
export type Btw = { id: string; question: string; answer: string; done: boolean; error?: string };

export function BtwCard({ btw, onClose, onToast }: { btw: Btw; onClose: () => void; onToast: (text: string) => void }) {
  return (
    <div className="btw-card msgin" role="dialog" aria-label="Side question">
      <div className="btw-head">
        <span className="btw-tag">/btw</span>
        <span className="strong ellipsis grow">{btw.question}</span>
        <button type="button" className="close" aria-label="Close the side question" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="btw-body scrolly">
        {btw.answer ? <Markdown text={btw.answer} onCopied={onToast} /> : !btw.error && <Skeleton rows={3} label="Thinking" />}
        {btw.error && <ErrorNote className="btw-error" text={btw.error} />}
      </div>
      <div className="tiny dim2">{btw.done ? "Not added to the chat. The foreman never saw this." : "Answering from what the foreman knows, without touching anything…"}</div>
    </div>
  );
}
