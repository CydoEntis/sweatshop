import { CHAT_SIZES, FONTS, THEMES, UI_SCALES, themeShades } from "../lib/theme";
import type { EffectsLevel, Settings } from "../lib/types";

export const EFFECTS: { id: EffectsLevel; name: string; desc: string }[] = [
  { id: "off", name: "Off", desc: "No fire, shaking or flying points. The score still counts." },
  { id: "low", name: "Low", desc: "A smaller fire and gentler shakes." },
  { id: "full", name: "Full", desc: "Everything, at full heat." },
];

/** The shades each theme's swatch shows: background, raised panel and text. */
const SWATCH = ["0a0908", "1c1814", "f5efe6"] as const;

export type Look = Pick<Settings, "theme" | "uiScale" | "effects" | "font" | "chatSize">;

/** Theme, UI size and effects: in Settings, and on the first-run screen. */
export function LookControls({ look, onChange, reducedBySystem }: { look: Look; onChange: (patch: Partial<Look>) => void; reducedBySystem?: boolean }) {
  return (
    <div className="col gap14">
      <div className="col gap6">
        <span className="strong">Theme</span>
        <div className="themes" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => {
            const shades = themeShades(t.id);
            return (
              <button key={t.id} type="button" role="radio" aria-checked={look.theme === t.id} className={`theme-pick${look.theme === t.id ? " on" : ""}`} onClick={() => onChange({ theme: t.id })}>
                <span className="theme-swatch" style={{ background: shades[SWATCH[0]] }} aria-hidden>
                  <span style={{ background: shades[SWATCH[1]] }} />
                  <span style={{ background: shades[SWATCH[2]] }} />
                  <span className="theme-hot" />
                </span>
                <span className="strong small">{t.name}</span>
                <span className="tiny dim">{t.desc}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="col gap6">
        <span className="strong">UI size</span>
        <div className="seg seg-wide" role="radiogroup" aria-label="UI size">
          {UI_SCALES.map((s) => (
            <button key={s.value} type="button" role="radio" aria-checked={look.uiScale === s.value} className={look.uiScale === s.value ? "on" : ""} onClick={() => onChange({ uiScale: s.value })}>
              {s.name}
            </button>
          ))}
        </div>
      </div>
      <div className="col gap6">
        <span className="strong">Font</span>
        <div className="seg seg-wide font-seg" role="radiogroup" aria-label="Font">
          {FONTS.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={look.font === f.id} className={look.font === f.id ? "on" : ""} style={{ fontFamily: f.stack }} onClick={() => onChange({ font: f.id })}>
              {f.name}
            </button>
          ))}
        </div>
      </div>
      <div className="col gap6">
        <span className="strong">Chat text size</span>
        <div className="seg seg-wide chat-size-seg" role="radiogroup" aria-label="Chat text size">
          {CHAT_SIZES.map((s) => (
            <button key={s.value} type="button" role="radio" aria-checked={look.chatSize === s.value} className={look.chatSize === s.value ? "on" : ""} onClick={() => onChange({ chatSize: s.value })}>
              <span style={{ fontSize: s.value }}>Aa</span> <span className="tiny dim">{s.name}</span>
            </button>
          ))}
        </div>
        <span className="small dim chat-size-sample" style={{ fontSize: look.chatSize }}>
          The crew reads every word you yell at this size.
        </span>
      </div>
      <div className="col gap6">
        <span className="strong">Effects</span>
        {reducedBySystem && <p className="small note-box">Your system asks for reduced motion, so effects stay off. Change it in your OS settings to bring the fire back.</p>}
        <div className="seg seg-wide" role="radiogroup" aria-label="Effects intensity">
          {EFFECTS.map((e) => (
            <button key={e.id} type="button" role="radio" aria-checked={look.effects === e.id} className={look.effects === e.id ? "on" : ""} onClick={() => onChange({ effects: e.id })}>
              {e.name}
            </button>
          ))}
        </div>
        <span className="small dim">{EFFECTS.find((e) => e.id === look.effects)?.desc}</span>
      </div>
    </div>
  );
}
