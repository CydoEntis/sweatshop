import type { Notify, ToastKind, ToastSpot } from "../../shared/types";
import { Label, Row, Seg, Switch, type Edit } from "./controls";

const SPOTS: { id: ToastSpot; name: string }[] = [
  { id: "tl", name: "Top left" },
  { id: "tc", name: "Top middle" },
  { id: "tr", name: "Top right" },
  { id: "bl", name: "Bottom left" },
  { id: "bc", name: "Bottom middle" },
  { id: "br", name: "Bottom right" },
];
const DEFAULT_SPOT = SPOTS[2]!;

const KINDS: { id: ToastKind; name: string; desc: string; color: string }[] = [
  { id: "needs", name: "Needs you", desc: "An order failed, or the foreman asked you something.", color: "#FF3D3D" },
  { id: "done", name: "Done", desc: "A crew finished and everything went fine.", color: "#6FD6A8" },
  { id: "bot", name: "Bot messages", desc: "A bot replied in a chat you aren't looking at.", color: "#F5C542" },
  { id: "achievement", name: "Achievements", desc: "You unlocked something. Probably by yelling.", color: "#F5C542" },
];

/** How long a card stays, in seconds; 0 keeps it until it's closed. */
const STAYS: { id: number; name: string }[] = [
  { id: 5, name: "5 seconds" },
  { id: 9, name: "9 seconds" },
  { id: 0, name: "Until I close it" },
];

export function Notifications({ settings, onChange, onPreview }: Edit & { onPreview: (kind: ToastKind) => void }) {
  const n = settings.notify;
  const set = (patch: Partial<Notify>) => onChange({ ...settings, notify: { ...n, ...patch } });
  const spot = SPOTS.find((s) => s.id === n.spot) ?? DEFAULT_SPOT;
  return (
    <div className="col gap8">
      <Row title="Where cards show up" desc={`Now: ${spot.name}. Bottom spots sit above the message box, so they never cover what you're typing.`}>
        <div className="spot-pick" role="radiogroup" aria-label="Where notifications show up">
          {SPOTS.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={n.spot === s.id} aria-label={s.name} title={s.name} className={`spot${n.spot === s.id ? " on" : ""}`} onClick={() => set({ spot: s.id })} />
          ))}
        </div>
      </Row>
      <Row title="Cards in the window" desc="Off hides every card below, but the dots in the sidebar stay.">
        <Switch on={n.inApp} label="Cards in the window" onChange={() => set({ inApp: !n.inApp })} />
      </Row>
      <Label>What to tell me about</Label>
      {KINDS.map((k) => (
        <div key={k.id} className="set-row" style={{ opacity: n.inApp ? 1 : 0.5 }}>
          <span className="dot" style={{ background: k.color }} />
          <span className="col gap2 grow">
            <span className="strong">{k.name}</span>
            <span className="small dim">{k.desc}</span>
          </span>
          <button type="button" className="btn-quiet small-btn" disabled={!n.inApp} onClick={() => onPreview(k.id)}>
            Show me
          </button>
          <Switch on={n.kinds[k.id]} label={k.name} disabled={!n.inApp} onChange={() => set({ kinds: { ...n.kinds, [k.id]: !n.kinds[k.id] } })} />
        </div>
      ))}
      <Label>Stay on screen</Label>
      <Seg label="How long cards stay" value={n.staySecs} options={STAYS} onPick={(staySecs) => set({ staySecs })} />
      <Label>Also</Label>
      <Row title="Play a ding" desc="When a project or bot you aren't looking at finishes.">
        <Switch on={n.sound} label="Play a ding" onChange={() => set({ sound: !n.sound })} />
      </Row>
      <Row title="System notifications" desc="A notification from your OS and a flashing taskbar icon, only while Sweatshop is in the background.">
        <Switch on={n.desktop} label="System notifications" onChange={() => set({ desktop: !n.desktop })} />
      </Row>
    </div>
  );
}
