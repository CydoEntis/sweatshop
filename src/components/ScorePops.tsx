export type Pop = { id: string; label: string; points?: number; kind: "bonus" | "total" | "event" };

/** Delay between one bonus and the next, so they read like hits landing. */
export const POP_STAGGER_MS = 110;

/** Fighting-game style score callouts that rise over the composer and fade. */
export function ScorePops({ pops }: { pops: Pop[] }) {
  return (
    <div className="pops" aria-live="polite">
      {pops.map((pop, i) => (
        <span key={pop.id} className={`pop ${pop.kind}`} style={{ animationDelay: `${i * POP_STAGGER_MS}ms` }}>
          {pop.points !== undefined && <b>+{pop.points.toLocaleString()}</b>} {pop.label}
        </span>
      ))}
    </div>
  );
}
