import { useEffect, useRef } from "react";

export type MenuEntry = { label: string; onPick: () => void; danger?: boolean } | "gap";
export type MenuAt = { x: number; y: number };

/** Keeps the menu inside the window when it opens near an edge. */
const EDGE = 8;

/** A right-click menu at the pointer. Any click elsewhere, Escape, or leaving the window closes it. */
export function ContextMenu({ at, label, items, onClose }: { at: MenuAt; label: string; items: MenuEntry[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("pointerdown", onClose);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onClose);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    el.style.left = `${Math.max(EDGE, Math.min(at.x, window.innerWidth - width - EDGE))}px`;
    el.style.top = `${Math.max(EDGE, Math.min(at.y, window.innerHeight - height - EDGE))}px`;
    el.querySelector<HTMLButtonElement>("button")?.focus();
  }, [at]);

  return (
    <div ref={box} role="menu" aria-label={label} className="pop-menu context-menu" style={{ left: at.x, top: at.y }} onPointerDown={(e) => e.stopPropagation()}>
      {items.map((item, i) =>
        item === "gap" ? (
          <span key={`gap${i}`} className="menu-gap" role="separator" />
        ) : (
          <button
            key={item.label}
            role="menuitem"
            type="button"
            className={`menu-item${item.danger ? " danger" : ""}`}
            onClick={() => {
              onClose();
              item.onPick();
            }}
          >
            {item.label}
          </button>
        ),
      )}
    </div>
  );
}
