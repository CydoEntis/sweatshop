import { CHAT_SIZES, CHAT_WIDTHS,FONTS, THEMES, UI_SCALES, themeShades, twinOf, type ThemeId } from "./theme";
import type { Settings } from "../../shared/types";
import { EFFECT_LEVELS } from "../rage/effects";
import { Select } from "../../shared/ui/Select";
import { Row, Seg } from "./controls";

export const EFFECTS = EFFECT_LEVELS;

/** The shades each theme's swatch shows: background, raised panel and text. */
const SWATCH = ["0a0908", "1c1814", "f5efe6"] as const;

export type Look = Pick<Settings, "theme" | "uiScale" | "effects" | "font" | "chatSize" | "chatWidth">;

/** Theme, font, sizes and effects, with a preview: in Settings, and on the first-run screen. */
export function LookControls({ look, onChange, reducedBySystem }: { look: Look; onChange: (patch: Partial<Look>) => void; reducedBySystem?: boolean }) {
  return (
    <div className="col gap14 look-controls">
      <div className="col gap14">
        <ThemePicks theme={look.theme} onPick={(theme) => onChange({ theme })} />
        <LookPreview look={look} />
      </div>
      <div className="col gap14">
        <Row title="Font" desc="For the app's text. The logo, score and headings stay as they are.">
          <Select label="Font" value={look.font} options={FONTS.map((f) => ({ value: f.id, name: f.name, style: { fontFamily: f.stack } }))} onChange={(font) => onChange({ font })} />
        </Row>
        <Row title="Chat text size" desc="Your orders and the crew's replies.">
          <Select label="Chat text size" value={look.chatSize} options={CHAT_SIZES.map((s) => ({ value: s.value, name: `${s.name} px`, style: { fontSize: s.value } }))} onChange={(chatSize) => onChange({ chatSize })} />
        </Row>
        <Row title="Chat width" desc="How much of a big screen the chat and message box use.">
          <Select label="Chat width" value={look.chatWidth} options={CHAT_WIDTHS.map((w) => ({ value: w.value, name: w.name }))} onChange={(chatWidth) => onChange({ chatWidth })} />
        </Row>
        <Row title="UI size" desc="Everything in the window, bigger or smaller.">
          <Select label="UI size" value={look.uiScale} options={UI_SCALES.map((s) => ({ value: s.value, name: s.name, desc: `${Math.round(s.value * 100)}%` }))} onChange={(uiScale) => onChange({ uiScale })} />
        </Row>
        <Row title="Effects" desc={reducedBySystem ? "Your system asks for reduced motion, so effects stay off. Change it in your OS settings to bring the fire back." : EFFECTS.find((e) => e.id === look.effects)?.desc}>
          <Select label="Effects" value={look.effects} disabled={reducedBySystem} options={EFFECTS.map((e) => ({ value: e.id, name: e.name, desc: e.desc }))} onChange={(effects) => onChange({ effects })} />
        </Row>
      </div>
    </div>
  );
}

const MODES = [
  { id: "dark", name: "Dark" },
  { id: "light", name: "Light" },
] as const;

function ThemePicks({ theme, onPick }: { theme: ThemeId; onPick: (theme: ThemeId) => void }) {
  const light = Boolean(THEMES.find((t) => t.id === theme)?.light);
  return (
    <div className="col gap6">
      <span className="strong">Theme</span>
      {/* Switching keeps the same look, on the other side. */}
      <Seg label="Light or dark" value={light ? "light" : "dark"} options={MODES} onPick={(mode) => (mode === "light") !== light && onPick(twinOf(theme))} />
      <div className="themes" role="radiogroup" aria-label="Theme">
        {THEMES.filter((t) => Boolean(t.light) === light).map((t) => {
          const shades = themeShades(t.id);
          return (
            <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} className={`theme-pick${theme === t.id ? " on" : ""}`} onClick={() => onPick(t.id)}>
              <span className="theme-swatch" data-tex={t.id} style={{ backgroundColor: shades[SWATCH[0]] }} aria-hidden>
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
  );
}

function LookPreview({ look }: { look: Look }) {
  const font = FONTS.find((f) => f.id === look.font) ?? FONTS[0];
  return (
    <div className="look-preview" aria-label="Preview" style={{ fontFamily: font.stack }}>
      <span className="look-preview-label">Preview</span>
      <div className="bubble-me look-preview-order" style={{ fontSize: look.chatSize }}>
        WHY IS THE BUILD STILL RED!!!
      </div>
      <div className="look-preview-reply" style={{ fontSize: look.chatSize }}>
        On it. Two helpers are on the tests, one on the <code>config.ts</code> typo.
      </div>
    </div>
  );
}
