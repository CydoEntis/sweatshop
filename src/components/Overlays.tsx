import { withCommas } from "../lib/format";
import type { Bonus } from "../lib/score";

export type Shout = { n: number; text: string; color: string; boxed: boolean; size?: number };
export type Banner = { n: number; text: string; sub: string };
export type Pops = { n: number; items: Bonus[]; mult: number; total: number };

/** Delay between one bonus and the next, so they read like hits landing. */
export const POP_STAGGER_MS = 90;

/** A word slammed onto the screen that then flies into the score: SHUT UP., FIRED, ×3 STREAK! */
export function ShoutWord({ shout }: { shout: Shout }) {
  return (
    <div
      key={shout.n}
      className={`slam disp${shout.boxed ? " boxed" : ""}`}
      role="status"
      style={{
        color: shout.color,
        borderColor: shout.color,
        fontSize: shout.size ?? 64,
        boxShadow: shout.boxed ? `0 0 60px ${shout.color}80` : undefined,
        textShadow: shout.boxed ? undefined : `0 6px 0 #0A0908, 0 0 40px ${shout.color}`,
      }}
    >
      {shout.text}
    </div>
  );
}

export function BannerWord({ banner, color }: { banner: Banner; color: string }) {
  return (
    <div key={banner.n} className="slam banner" role="status">
      <div className="disp banner-text" style={{ color, textShadow: `0 6px 0 #0A0908, 0 0 40px ${color}` }}>
        {banner.text}
      </div>
      <div className="banner-sub">{banner.sub}</div>
    </div>
  );
}

/** Fighting-game style bonuses, one line each, then the total. */
export function BonusPops({ pops, color }: { pops: Pops; color: string }) {
  return (
    <div key={pops.n} className="pops" aria-hidden>
      {pops.items.map((b, i) => (
        <div key={i} className="pi disp pop-line" style={{ animationDelay: `${i * POP_STAGGER_MS}ms` }}>
          <span>{b.label}</span>
          <span className="gold">+{withCommas(b.points)}</span>
        </div>
      ))}
      <div className="big disp pop-total" style={{ animationDelay: `${pops.items.length * POP_STAGGER_MS + 120}ms`, color, textShadow: `0 2px 0 #0A0908, 0 0 16px ${color}` }}>
        {pops.mult > 1 && <span className="small">×{pops.mult}</span>}+{withCommas(pops.total)}
      </div>
    </div>
  );
}

export function EmptyFloor({ onNew }: { onNew: () => void }) {
  return (
    <main className="empty">
      <h1 className="disp">No floors open.</h1>
      <p className="lead-orange">You yell at the foreman. The foreman hires the crew.</p>
      <div className="steps3">
        <div>
          <span className="disp">1 · Open a project</span>
          <span>Pick a folder and a foreman: Claude Code or Codex.</span>
        </div>
        <div>
          <span className="disp" style={{ color: "#FF9F1C" }}>
            2 · Yell at the foreman
          </span>
          <span>The only agent you talk to. Angry typing heats the floor.</span>
        </div>
        <div>
          <span className="disp" style={{ color: "#FF1F3D" }}>
            3 · Watch the crew
          </span>
          <span>Helper agents clock in and work in parallel.</span>
        </div>
      </div>
      <button type="button" className="btn-outline" onClick={onNew}>
        Open a project
      </button>
    </main>
  );
}
