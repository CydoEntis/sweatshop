import { useEffect, useRef, useState } from "react";
import { Markdown } from "../chat/Markdown";
import { INSTRUCTIONS_MAX } from "./bots";
import { insertAt, matchInserts, slashAt, wordCount, type Insert } from "./instructions";

const PLACEHOLDER = "Click and type what this bot should do with every order. Type / for headings, lists and ready sections.";

/**
 * A bot's instructions: what is sent to the agent with every order. A plain textarea while typing
 * and the rendered Markdown otherwise; a click anywhere on the document goes back to typing, and
 * a "/" at the start of a line opens the Insert menu.
 */
export function InstructionsEditor({ value, onChange, note }: { value: string; onChange: (text: string) => void; note?: string }) {
  const [editing, setEditing] = useState(!value.trim());
  const [caret, setCaret] = useState(0);
  const [hi, setHi] = useState(0);
  const [hidden, setHidden] = useState<number>();
  const area = useRef<HTMLTextAreaElement>(null);
  const typing = useRef(false);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, editing]);

  useEffect(() => {
    const el = area.current;
    if (!editing || !el || !typing.current) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  const slash = slashAt(value, caret);
  const items = slash && slash.start !== hidden ? matchInserts(slash.query) : [];
  const pick = (item: Insert) => {
    const next = insertAt(value, caret, item);
    onChange(next.text);
    setCaret(next.caret);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(next.caret, next.caret);
    });
  };
  const edit = () => {
    typing.current = true;
    setEditing(true);
  };

  return (
    <section className="ins" aria-label="Instructions">
      <header className="ins-head">
        <span className="bb-label">Instructions</span>
        <span className="tiny dim">Sent to the agent with every order</span>
        <span className="grow" />
        <span className="mono tiny dim2">
          {wordCount(value)} words{note ? ` · ${note}` : ""}
        </span>
      </header>
      <div className="ins-doc" onClick={() => (editing ? area.current?.focus() : edit())}>
        {editing ? (
          <textarea
            ref={area}
            className="ins-text"
            aria-label="Instructions"
            value={value}
            maxLength={INSTRUCTIONS_MAX}
            placeholder={PLACEHOLDER}
            spellCheck={false}
            onChange={(e) => {
              onChange(e.target.value);
              setCaret(e.target.selectionStart);
              setHi(0);
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onBlur={() => value.trim() && setEditing(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (items.length && slash) setHidden(slash.start);
                else e.currentTarget.blur();
                return;
              }
              if (!items.length) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setHi((hi + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
              } else if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                const item = items[hi % items.length];
                if (item) pick(item);
              }
            }}
          />
        ) : (
          <div
            className="ins-read"
            role="button"
            tabIndex={0}
            aria-label="Instructions: click to edit"
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), edit())}
          >
            <Markdown text={value} />
          </div>
        )}
        {editing && items.length > 0 && (
          <div className="ins-menu" role="listbox" aria-label="Insert">
            <span className="menu-label">INSERT</span>
            {items.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={i === hi % items.length}
                className={`ins-item${i === hi % items.length ? " on" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(item)}
              >
                <span className="ins-icon mono">{item.icon}</span>
                <span className="col">
                  <b>{item.label}</b>
                  <span className="tiny dim">{item.hint}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
