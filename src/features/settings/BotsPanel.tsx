import type { Bot } from "../bots/bots";
import { BotPortrait } from "../bots/BotPortrait";
import { Label, Row } from "./controls";

const FACES_SHOWN = 6;

export function BotsPanel({ bots, onBreakRoom, onBuildBot }: { bots: Bot[]; onBreakRoom: () => void; onBuildBot: () => void }) {
  const staff = bots.filter((b) => b.status !== "fired");
  const count = (s: Bot["status"]) => bots.filter((b) => b.status === s).length;
  return (
    <div className="col gap8">
      <div className="set-row bots-hero">
        <span className="bots-faces">
          {staff.slice(0, FACES_SHOWN).map((b) => (
            <BotPortrait key={b.id} look={b.look} size={40} />
          ))}
        </span>
        <span className="col gap2 grow">
          <span className="strong">Bots are always on</span>
          <span className="small dim">They live in the Bots tab of the sidebar. Chat with one, or put a few on a Bot team run by a PM bot.</span>
        </span>
      </div>
      <Label>Your crew</Label>
      <Row title="Break Room" desc={`${staff.length} on staff · ${count("bench")} on the bench · ${count("fired")} fired`}>
        <button type="button" className="btn-cream small-btn" onClick={onBreakRoom}>
          Open
        </button>
      </Row>
      <Row title="Build a bot" desc="Pick a head, eyes, hat and paint, then give them a personality.">
        <button type="button" className="btn-hot small-btn" onClick={onBuildBot}>
          Build
        </button>
      </Row>
      <Label>Good to know</Label>
      <Row title="Personalities change the voice, not the work" desc="A bot talks in character, but the agent underneath still writes normal code. Each bot keeps its own notes file, so it remembers you between chats." />
    </div>
  );
}
