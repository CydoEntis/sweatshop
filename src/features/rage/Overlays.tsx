import { withCommas } from "../../shared/format";
import { showCombo } from "../../shared/keys";
import { MASCOT } from "../../shared/ui/Brand";
import type { Bonus } from "./score";

export type Shout = { n: number; text: string; color: string; boxed: boolean; size?: number };
export type Banner = { n: number; text: string; sub: string };
export type Pops = { n: number; items: Bonus[]; mult: number; total: number };

/** Delay between one bonus and the next, so they read like hits landing. */
export const POP_STAGGER_MS = 90;

const slamShadow = (color: string) => `0 6px 0 #0A0908, 0 0 40px ${color}`;
const popDelay = (step: number) => `${step * POP_STAGGER_MS}ms`;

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
        textShadow: shout.boxed ? undefined : slamShadow(shout.color),
      }}
    >
      {shout.text}
    </div>
  );
}

export function BannerWord({ banner, color }: { banner: Banner; color: string }) {
  return (
    <div key={banner.n} className="slam banner" role="status">
      <div className="disp banner-text" style={{ color, textShadow: slamShadow(color) }}>
        {banner.text}
      </div>
      <div className="banner-sub">{banner.sub}</div>
    </div>
  );
}

/** Fighting-game style bonuses, one line each, then the total. */
export function BonusPops({ pops, color }: { pops: Pops; color: string }) {
  const steps = pops.items.length;
  return (
    <div key={pops.n} className="pops" aria-hidden>
      {pops.items.map((b, i) => (
        <div key={i} className="pi pop-line" style={{ animationDelay: popDelay(i) }}>
          <span className="dim">{b.label}</span>
          <span className="disp it strong">+{withCommas(b.points)}</span>
        </div>
      ))}
      {pops.mult > 1 && (
        <div className="pi pop-mult disp it" style={{ animationDelay: popDelay(steps), color }}>
          ×{pops.mult} streak
        </div>
      )}
      <div className="big disp it pop-total" style={{ animationDelay: popDelay(steps + 1), color, textShadow: `0 2px 0 #0A0908, 0 0 16px ${color}` }}>
        +{withCommas(pops.total)}
      </div>
    </div>
  );
}

/** The main area with no floor picked: a quiet screen with one hot word, and two ways in. */
export function EmptyFloor({ onNew, onChat }: { onNew: () => void; onChat: () => void }) {
  return (
    <div className="empty">
      <img className="empty-mark" src={MASCOT} alt="" draggable={false} />
      <h1 className="disp it">
        How do you want to <span className="rage-word">rage</span> today?
      </h1>
      <div className="empty-actions">
        <button type="button" className="link-act" onClick={onNew}>
          New project
        </button>
        <kbd className="kbd">{showCombo("Mod+N")}</kbd>
        <button type="button" className="link-act gap-left" onClick={onChat}>
          Just chat
        </button>
      </div>
      <p className="empty-note">You yell at the foreman. The foreman hires the crew.</p>
    </div>
  );
}
