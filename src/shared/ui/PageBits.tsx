import { shortAgo } from "../format";

/** A tracker or GitHub label in its own colour; a label with none is grey. */
export function LabelChip({ name, color }: { name: string; color: string | null }) {
  const c = color ? `#${color.replace(/^#/, "")}` : "#8a8073";
  return (
    <span className="pg-label" style={{ ["--lc" as string]: c }}>
      <i aria-hidden />
      {name}
    </span>
  );
}

/** Up to `max` labels, then "+N". */
export function Labels({ labels, max = 3 }: { labels: { name: string; color: string | null }[]; max?: number }) {
  const shown = labels.slice(0, max);
  return (
    <span className="pg-labels">
      {shown.map((l) => (
        <LabelChip key={l.name} {...l} />
      ))}
      {labels.length > max && <span className="tiny dim">+{labels.length - max}</span>}
    </span>
  );
}

const AVATAR_COLORS = ["#F5C542", "#6FD6A8", "#7FB0FF", "#FF7AA8", "#B9A3F5", "#FF9F1C", "#5FD3E0"];

function hue(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/** A person as a coloured circle with their initials: trackers send names, not pictures Sweatshop may load. */
export function Initials({ name, bot }: { name: string; bot?: boolean }) {
  const parts = name
    .replace(/[._-]+/g, " ")
    .trim()
    .split(/\s+/);
  const letters = (parts.length > 1 ? `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}` : name.slice(0, 1)).toUpperCase();
  return (
    <span className={`pg-avatar${bot ? " bot" : ""}`} style={{ background: hue(name) }} title={bot ? `${name} (bot)` : name} aria-label={name}>
      {letters}
    </span>
  );
}

/** How long ago, short. */
export function Age({ at, now }: { at: string | null; now: number }) {
  const t = at ? Date.parse(at) : NaN;
  return <span className="pg-age mono">{Number.isFinite(t) ? shortAgo(Math.max(0, now - t)) : "—"}</span>;
}
