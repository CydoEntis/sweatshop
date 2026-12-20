/** Grey placeholder lines that shimmer while something loads, shaped like what's coming. */
export function Skeleton({ rows = 3, label, widths = ["80%", "60%", "70%", "45%"], icon = false }: { rows?: number; label: string; widths?: string[]; icon?: boolean }) {
  return (
    <div className="skel" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="skel-row">
          {icon && <span className="skel-bar skel-icon" />}
          <span className="skel-bar" style={{ width: widths[i % widths.length] }} />
        </span>
      ))}
    </div>
  );
}

/** One placeholder block, for a picture or a card that isn't ready yet. */
export function SkeletonBlock({ label, className = "" }: { label: string; className?: string }) {
  return <span className={`skel-bar skel-block ${className}`} role="status" aria-label={label} />;
}
