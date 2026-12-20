import { useEffect, useRef, type ReactNode } from "react";

export function Modal({ label, width, tone, onClose, children }: { label: string; width: number; tone?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = box.current?.querySelector<HTMLElement>("[data-autofocus]") ?? box.current?.querySelector<HTMLElement>("button, input, select");
    first?.focus();
  }, []);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={label} className="modal scrolly" style={{ width, borderColor: tone }}>
        {children}
      </div>
    </div>
  );
}

export function Confirm({
  title,
  text,
  color,
  keep,
  go,
  onClose,
  onGo,
}: {
  title: string;
  text: string;
  color: string;
  keep: string;
  go: string;
  onClose: () => void;
  onGo: () => void;
}) {
  return (
    <Modal label={title} width={500} tone={`${color}88`} onClose={onClose}>
      <h2 className="disp modal-title" style={{ color }}>
        {title}
      </h2>
      <p className="modal-text">{text}</p>
      <div className="modal-actions">
        <button type="button" className="btn-quiet" onClick={onClose}>
          {keep}
        </button>
        <button type="button" className="btn-danger" style={{ background: color }} onClick={onGo}>
          {go}
        </button>
      </div>
    </Modal>
  );
}
