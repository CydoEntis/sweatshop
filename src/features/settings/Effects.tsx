import { LookControls } from "./LookControls";
import { Row, Switch, type Edit } from "./controls";

const DIMMED = 0.45;

export function Effects({ settings, onChange, reducedBySystem }: Edit & { reducedBySystem: boolean }) {
  const off = settings.effects === "off" || reducedBySystem;
  const flip = (key: "shake" | "words" | "popups") => onChange({ ...settings, [key]: !settings[key] });
  return (
    <div className="col gap14">
      <LookControls look={settings} reducedBySystem={reducedBySystem} onChange={(patch) => onChange({ ...settings, ...patch })} />
      <div className="col gap8" aria-disabled={off} style={{ opacity: off ? DIMMED : 1 }}>
        <Row title="Shake" desc="The message box and the screen shake when you rage.">
          <Switch on={settings.shake} label="Shake" disabled={off} onChange={() => flip("shake")} />
        </Row>
        <Row title="Stamped words" desc="SHUT UP, FIRED and the banners, big across the screen.">
          <Switch on={settings.words} label="Stamped words" disabled={off} onChange={() => flip("words")} />
        </Row>
        <Row title="Bonus pop-ups" desc="The points you earned, beside the chat after each order.">
          <Switch on={settings.popups} label="Bonus pop-ups" disabled={off} onChange={() => flip("popups")} />
        </Row>
      </div>
    </div>
  );
}
