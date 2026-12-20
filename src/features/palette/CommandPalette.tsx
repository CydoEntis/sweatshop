import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { showCombo } from "../../shared/keys";
import { searchPalette, type PaletteItem } from "./palette";
import { ICON, Stroke } from "../../shared/ui/Icons";

/** The most rows shown at once; typing narrows the rest. */
const MAX_ROWS = 60;

/**
 * Jump to any project or bot, or run any action, by typing. Arrow keys move, Enter runs, Escape
 * or a click outside closes it.
 */
export function CommandPalette({ items, onClose }: { items: PaletteItem[]; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => searchPalette(items, typed).slice(0, MAX_ROWS), [items, typed]);
  const at = Math.min(active, Math.max(0, shown.length - 1));

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-row="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const run = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((at + step + shown.length) % Math.max(1, shown.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(shown[at]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <div className="palette-back" onPointerDown={onClose}>
      <div className="palette" role="dialog" aria-label="Command palette" onPointerDown={(e) => e.stopPropagation()} onKeyDown={onKey}>
        <div className="palette-field">
          <Stroke d={ICON.search} size={15} width={2.2} />
          <input
            autoFocus
            aria-label="Search projects, bots and actions"
            placeholder="Jump to a project or bot, or run an action…"
            value={typed}
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={shown[at] ? `palette-${shown[at].id}` : undefined}
            onChange={(e) => {
              setTyped(e.target.value);
              setActive(0);
            }}
          />
        </div>
        <div className="palette-list scrolly" id="palette-list" role="listbox" ref={list}>
          {shown.length === 0 && <p className="palette-empty">Nothing matches.</p>}
          {shown.map((item, i) => (
            <div key={item.id}>
              {/* A group's name heads its first row, both with nothing typed and in ranked results. */}
              {(i === 0 || shown[i - 1]?.group !== item.group) && <div className="palette-group">{item.group}</div>}
              <PaletteRow item={item} row={i} on={i === at} onPoint={() => i !== at && setActive(i)} onRun={() => run(item)} />
            </div>
          ))}
        </div>
        <div className="palette-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> run
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}

function PaletteRow({ item, row, on, onPoint, onRun }: { item: PaletteItem; row: number; on: boolean; onPoint: () => void; onRun: () => void }) {
  return (
    <button type="button" role="option" id={`palette-${item.id}`} data-row={row} aria-selected={on} className={`palette-row${on ? " on" : ""}`} onPointerMove={onPoint} onClick={onRun}>
      <span className="ellipsis">{item.label}</span>
      {item.hint && <span className="palette-hint ellipsis">{item.hint}</span>}
      <span className="grow" />
      {item.keys && <kbd>{showCombo(item.keys)}</kbd>}
    </button>
  );
}
