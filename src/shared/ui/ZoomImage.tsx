import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** A small picture that opens over the whole window on click. A click or Escape closes it. */
export function ZoomImage({ src, alt }: { src: string; alt: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className="zoom-thumb" aria-label={`Open ${alt}`} onClick={() => setOpen(true)}>
        <img src={src} alt={alt} />
      </button>
      {open && <Viewer src={src} alt={alt} onClose={close} />}
    </>
  );
}

function Viewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  useEffect(() => {
    const before = document.activeElement;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape closes the picture only; it mustn't also reach whatever else listens for it.
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before instanceof HTMLElement) before.focus();
    };
  }, [onClose]);
  return createPortal(
    <div className="zoom-scrim" role="dialog" aria-modal="true" aria-label={alt}>
      <button type="button" className="zoom-close" aria-label="Close picture" autoFocus onClick={onClose}>
        <img src={src} alt={alt} />
      </button>
    </div>,
    document.body,
  );
}
