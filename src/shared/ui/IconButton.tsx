import { ICON, Stroke } from "./Icons";

/** A button that is only an icon: the label is its accessible name and its tooltip. */
export function IconButton({ icon, label, onClick, disabled, danger, type = "button" }: { icon: keyof typeof ICON; label: string; onClick?: () => void; disabled?: boolean; danger?: boolean; type?: "button" | "submit" }) {
  return (
    <button type={type} className={`icon-btn${danger ? " danger" : ""}`} aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <Stroke d={ICON[icon]} size={16} width={2} />
    </button>
  );
}
