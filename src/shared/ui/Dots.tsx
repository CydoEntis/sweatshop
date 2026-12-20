/** Three dots pulsing one after another in `color`: someone is typing or working. */
export function Dots({ color, small = false }: { color: string; small?: boolean }) {
  return (
    <span className="dots">
      {[0, 1, 2].map((i) => (
        <span key={i} className={small ? "dot small-dot" : "dot"} style={{ background: color, animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  );
}
