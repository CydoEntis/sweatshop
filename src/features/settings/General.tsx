import { useState } from "react";
import { hints, useHintsOn } from "../onboarding/hints";
import { RERUN } from "../onboarding/setup";
import { Label, Row, Seg, Switch, type Edit } from "./controls";

const REMIND_AT = [
  { id: 0, name: "Off" },
  { id: 70, name: "70%" },
  { id: 80, name: "80%" },
  { id: 85, name: "85%" },
  { id: 90, name: "90%" },
  { id: 95, name: "95%" },
];

export function General({ settings, onChange, onReset, onClose }: Edit & { onReset: () => void; onClose: () => void }) {
  const [armed, setArmed] = useState(false);
  const hintsOn = useHintsOn();
  const flip = (key: "sound" | "copyOnSelect") => onChange({ ...settings, [key]: !settings[key] });
  const flipVoice = (key: "on" | "shoutCaps") => onChange({ ...settings, voice: { ...settings.voice, [key]: !settings.voice[key] } });
  return (
    <div className="col gap8">
      <Label>Feel</Label>
      <Row title="Sound" desc="Clock-ins, stamps, shut up, boiling point.">
        <Switch on={settings.sound} label="Sound" onChange={() => flip("sound")} />
      </Row>
      <Row title="Copy when you select" desc="Selecting chat text copies it, like a terminal. Never in the message box.">
        <Switch on={settings.copyOnSelect} label="Copy when you select" onChange={() => flip("copyOnSelect")} />
      </Row>
      <Label>Long chats</Label>
      <Row title="Remind me to compact at" desc="When a reply leaves the chat this full, a note under it offers to compact. It never compacts by itself.">
        <Seg label="Remind me to compact at" value={settings.compactRemind} options={REMIND_AT} onPick={(compactRemind) => onChange({ ...settings, compactRemind })} />
      </Row>
      <Label>Voice orders</Label>
      <Row title="Mic button in the message box" desc="Speech is written down on this computer. The voice model (about 80 MB) downloads from Hugging Face the first time.">
        <Switch on={settings.voice.on} label="Mic button" onChange={() => flipVoice("on")} />
      </Row>
      <Row title="Yelling comes out in CAPITALS" desc="An order you mostly yelled is written in capitals.">
        <Switch on={settings.voice.shoutCaps} disabled={!settings.voice.on} label="Yelling in capitals" onChange={() => flipVoice("shoutCaps")} />
      </Row>
      <Label>Getting started</Label>
      <Row title="Hints" desc="Short tips beside the thing they're about, each shown once.">
        <button type="button" className="btn-quiet small-btn" onClick={() => hints.reset()}>
          Show them again
        </button>
        <Switch on={hintsOn} label="Hints" onChange={() => hints.setOn(!hintsOn)} />
      </Row>
      <Row title="First-run setup" desc="The six steps you get on a first launch: agents, machines, effects and a first project.">
        <button type="button" className="btn-quiet small-btn" onClick={() => (onChange({ ...settings, ...RERUN }), onClose())}>
          Run it again
        </button>
      </Row>
      <Label>Tone</Label>
      <Row title="The jokes stay in Sweatshop" desc="Rage, slang and personalities only show in Sweatshop's own screens. The work your agents do stays normal code and normal answers." />
      <Label>Start over</Label>
      <Row danger title="Reset to first launch" desc="Forgets every project, chat, bot, score, achievement and setting. Files in your folders stay.">
        <button type="button" className="btn-danger-soft" onClick={() => (armed ? (onReset(), onClose()) : setArmed(true))} onBlur={() => setArmed(false)}>
          {armed ? "Sure? Click again" : "Reset"}
        </button>
      </Row>
    </div>
  );
}
