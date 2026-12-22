import { useState } from "react";
import { blankBot, type Bot } from "../bots/bots";
import { BotBuilder } from "../bots/BotBuilder";
import { newId } from "../projects/floor";
import { BotPortrait } from "../bots/BotPortrait";
import { Label, Row } from "./controls";

const FACES_SHOWN = 6;

export function BotsPanel({ bots, onBreakRoom, onSave }: { bots: Bot[]; onBreakRoom: () => void; onSave: (bot: Bot) => void }) {
  const [building, setBuilding] = useState<Bot>();
  const staff = bots.filter((b) => b.status !== "fired");
  const count = (s: Bot["status"]) => bots.filter((b) => b.status === s).length;
  if (building)
    return (
      <BotBuilder
        initial={building}
        isNew
        onCancel={() => setBuilding(undefined)}
        onSave={(bot) => {
          onSave(bot);
          setBuilding(undefined);
        }}
      />
    );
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
      <Row title="Build a bot" desc="Pick a head, eyes, hat and paint, then write their instructions.">
        <button type="button" className="btn-hot small-btn" onClick={() => setBuilding(blankBot(newId("bot")))}>
          Build
        </button>
      </Row>
      <Label>Good to know</Label>
      <Row title="Instructions go with every order" desc="What you write for a bot is sent to the agent with each order. Each bot keeps its own notes file, so it remembers you between chats." />
    </div>
  );
}
