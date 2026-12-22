import type { CSSProperties } from "react";
import { Row } from "../settings/controls";
import { LANES } from "./line";
import { DEFAULT_PHASE_COLORS, PHASE_SWATCHES, resolvePhaseColors, withPhaseColor, type PhaseColors } from "./phaseColors";

/** Icon paths for the empty lane and the settings tab. */
export const TRAY = "M3 13h5l1.5 3h5L16 13h5M3 13l2.5-7h13L21 13v6H3z";
export const PALETTE = "M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-1.3-1-1.5-1-2.7 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01";

const swatch = (color: string) => ({ "--swatch": color }) as CSSProperties;

/** A swatch row per phase, "Default" for the theme's own colour, and one button to undo them all. */
export function PhaseColorsSection({ colors, onChange }: { colors: PhaseColors; onChange: (next: PhaseColors) => void }) {
  const shown = resolvePhaseColors(colors);
  return (
    <>
      {LANES.map((l) => (
        <Row key={l.id} title={`${l.n} ${l.name}`} desc={l.does}>
          <span className="fx-phase-swatches" role="group" aria-label={`${l.name} colour`}>
            <button type="button" className="fx-swatch default" style={swatch(DEFAULT_PHASE_COLORS[l.id])} aria-pressed={!colors[l.id]} title="Default" aria-label={`${l.name}: default`} onClick={() => onChange(withPhaseColor(colors, l.id, null))} />
            {PHASE_SWATCHES.map((c) => (
              <button key={c} type="button" className="fx-swatch" style={swatch(c)} aria-pressed={shown[l.id] === c} title={c} aria-label={`${l.name}: ${c}`} onClick={() => onChange(withPhaseColor(colors, l.id, c))} />
            ))}
          </span>
        </Row>
      ))}
      <div className="fx-phase-actions">
        <button type="button" className="btn-line" disabled={Object.keys(colors).length === 0} onClick={() => onChange({})}>
          Reset to defaults
        </button>
      </div>
    </>
  );
}
