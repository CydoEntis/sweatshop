import { useState, type ReactNode } from "react";
import { ICON, Stroke } from "../../shared/ui/Icons";

export type QueueActions = { remove: (index: number) => void; edit: (index: number, words: string) => void; sendNow: (index: number) => void };

const PENCIL = "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4";
/** A lightning bolt: send this one now, past the queue. */
const BOLT = "M13 2L4 14h7l-1 8 9-12h-7z";
const CROSS = "M6 6l12 12M18 6L6 18";

type Editing = { index: number; words: string };

/**
 * Orders waiting their turn. With several, they fold into a stack of cards (click it to fan them
 * out); each card can be changed, sent now (stopping the foreman) or dropped.
 */
export function QueueStack({ queued, actions, sendNowKey }: { queued: string[]; actions: QueueActions; sendNowKey: string }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Editing>();
  const save = () => {
    if (editing && editing.words.trim()) actions.edit(editing.index, editing.words.trim());
    setEditing(undefined);
  };
  const several = queued.length > 1;
  if (several && !open) return <FoldedStack queued={queued} onOpen={() => setOpen(true)} />;
  return (
    <div className="queue-stack msgin" aria-label="Queued orders">
      {several && (
        <button type="button" className="queue-head" aria-expanded onClick={() => setOpen(false)}>
          <QueueCount n={queued.length} />
          <span className="grow" />
          <span className="dim2">Fold</span>
          <span style={{ transform: "rotate(180deg)", display: "grid" }}>
            <Stroke d={ICON.down} size={13} width={2.4} />
          </span>
        </button>
      )}
      {queued.map((words, i) => (
        <div key={i} className="queue-row">
          <span className="queue-tag">{i === 0 ? "Next" : `#${i + 1}`}</span>
          {editing?.index === i ? (
            <QueueEdit words={editing.words} onChange={(next) => setEditing({ index: i, words: next })} onSave={save} onCancel={() => setEditing(undefined)} />
          ) : (
            <>
              <span className="queue-words ellipsis">{words}</span>
              <QueueIcon label="Change this order" onClick={() => setEditing({ index: i, words })}>
                <Stroke d={PENCIL} size={13} width={2} />
              </QueueIcon>
            </>
          )}
          <QueueIcon hot label="Send this now" title={`Send now: stops the foreman and sends this one at once. ${sendNowKey} does the same from the box.`} onClick={() => actions.sendNow(i)}>
            <Stroke d={BOLT} size={14} width={2} />
          </QueueIcon>
          <QueueIcon label="Remove from the queue" onClick={() => actions.remove(i)}>
            <Stroke d={CROSS} size={11} width={2.4} />
          </QueueIcon>
        </div>
      ))}
    </div>
  );
}

function FoldedStack({ queued, onOpen }: { queued: string[]; onOpen: () => void }) {
  return (
    <button type="button" className="queue-stack stacked msgin" aria-expanded={false} title="Show every queued order" onClick={onOpen}>
      <QueueCount n={queued.length} />
      <span className="queue-next ellipsis">
        <span className="dim2">Next:</span> {queued[0]}
      </span>
      <Stroke d={ICON.down} size={13} width={2.4} />
    </button>
  );
}

const QueueCount = ({ n }: { n: number }) => <span className="queue-count">{n} queued</span>;

function QueueIcon({ label, title = label, hot, onClick, children }: { label: string; title?: string; hot?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`queue-icon${hot ? " hot" : ""}`} aria-label={label} title={title} onClick={onClick}>
      {children}
    </button>
  );
}

/** Enter or leaving the field keeps the change; Escape drops it. */
function QueueEdit({ words, onChange, onSave, onCancel }: { words: string; onChange: (words: string) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <input
      className="queue-edit"
      autoFocus
      aria-label="Change this queued order"
      value={words}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onSave}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onSave();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
    />
  );
}
