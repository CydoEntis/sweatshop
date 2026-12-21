import { useEffect, useRef, useState } from "react";
import { answerText, type Ask } from "./ask";

/**
 * The foreman's question, over the message box, the way the CLI asks: arrow keys or a number pick
 * an option, Enter sends it, and the last row takes your own answer. Escape puts it away, and the
 * message box works as usual.
 */
export function AskCard({ ask, who, onAnswer, onDismiss }: { ask: Ask; who: string; onAnswer: (text: string) => void; onDismiss: () => void }) {
  const own = ask.options.length;
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [typed, setTyped] = useState("");
  const card = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  // The card takes the keyboard when it shows, like the CLI's own prompt, unless the boss is in
  // the middle of typing: their next Enter must not pick an answer.
  useEffect(() => {
    const at = document.activeElement;
    if (!(at instanceof HTMLTextAreaElement && at.value.trim())) card.current?.focus();
  }, []);
  useEffect(() => {
    if (active === own) field.current?.focus();
    else if (document.activeElement === field.current) card.current?.focus();
  }, [active, own]);

  const send = (chosen: number[]) => {
    const text = answerText(ask, chosen, active === own ? typed : "");
    if (text) onAnswer(text);
  };
  const choose = (i: number) => {
    setActive(i);
    if (i === own) return;
    if (!ask.multiSelect) return send([i]);
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i].sort()));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const inField = e.target === field.current;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onDismiss();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : own)) % (own + 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active === own) send([]);
      else if (ask.multiSelect) send(picked.length ? picked : [active]);
      else send([active]);
    } else if (!inField && e.key === " " && ask.multiSelect && active < own) {
      e.preventDefault();
      choose(active);
    } else if (!inField && /^[1-9]$/.test(e.key) && Number(e.key) <= own + 1) {
      e.preventDefault();
      choose(Number(e.key) - 1);
    } else if (!inField && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Any other letter starts your own answer.
      setActive(own);
    }
  };

  return (
    <div ref={card} className="ask-card msgin" role="dialog" aria-label={`${who} asks: ${ask.question}`} tabIndex={-1} onKeyDown={onKey}>
      <div className="ask-head">
        <span className="ask-tag">Question</span>
        <span className="tiny dim2">from {who}</span>
      </div>
      <div className="ask-question">{ask.question}</div>
      <div className="ask-options" role={ask.multiSelect ? "group" : "radiogroup"} aria-label="Answers">
        {ask.options.map((o, i) => (
          <button
            key={i}
            type="button"
            role={ask.multiSelect ? "checkbox" : "radio"}
            aria-checked={ask.multiSelect ? picked.includes(i) : active === i}
            className={`ask-option${active === i ? " on" : ""}${picked.includes(i) ? " picked" : ""}`}
            onPointerMove={() => active !== i && setActive(i)}
            onClick={() => choose(i)}
          >
            <span className="ask-num">{ask.multiSelect ? (picked.includes(i) ? "✓" : i + 1) : i + 1}</span>
            <span className="col gap2 minw0">
              <span className="ask-label">{o.label}</span>
              {o.description && <span className="ask-desc">{o.description}</span>}
            </span>
          </button>
        ))}
        <label className={`ask-option ask-own${active === own ? " on" : ""}`} onPointerDown={() => setActive(own)}>
          <span className="ask-num">{own + 1}</span>
          <input ref={field} value={typed} placeholder="Type your own answer…" aria-label="Your own answer" onChange={(e) => setTyped(e.target.value)} onFocus={() => setActive(own)} />
        </label>
      </div>
      <AskFoot last={own + 1} multi={ask.multiSelect} />
    </div>
  );
}

function AskFoot({ last, multi }: { last: number; multi: boolean }) {
  return (
    <div className="ask-foot">
      <span>
        <kbd>↑</kbd>
        <kbd>↓</kbd> or <kbd>1</kbd>–<kbd>{last}</kbd> choose
      </span>
      {multi && (
        <span>
          <kbd>Space</kbd> tick
        </span>
      )}
      <span>
        <kbd>Enter</kbd> send
      </span>
      <span>
        <kbd>Esc</kbd> answer in the box instead
      </span>
    </div>
  );
}
