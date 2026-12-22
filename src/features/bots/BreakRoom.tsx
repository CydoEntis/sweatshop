import { useState } from "react";
import { blankBot, type Bot, type BotStatus } from "./bots";
import { botModelName } from "./botModel";
import type { Project } from "../../shared/types";
import { MARK } from "../../shared/ui/Brand";
import { newId } from "../projects/floor";
import { BotPortrait } from "./BotPortrait";
import { Modal } from "../../shared/ui/Dialogs";
import { BotBuilder } from "./BotBuilder";
import { BotDetail } from "./BotDetail";
import { doing, groupOf, GROUPS } from "./room";

/** Every bot by where it is, and the one you pick: what it's doing, what it's good at, its record. */
export function BreakRoom({
  bots,
  projects,
  onSave,
  onToast,
  onChat,
  onStatus,
  onForget,
  onOpenProject,
  onClose,
  editing: openOn,
}: {
  bots: Bot[];
  projects: Project[];
  /** Opens straight in the builder on this bot (a new one, or one to edit). */
  editing?: Bot;
  onSave: (bot: Bot) => void;
  onToast: (text: string) => void;
  onChat: (botId: string) => void;
  onStatus: (botId: string, status: BotStatus) => void;
  onForget: (botId: string) => void;
  onOpenProject: (projectId: string) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<Bot | undefined>(openOn);
  const [picked, setPicked] = useState<string | undefined>(bots.find((b) => b.status !== "fired")?.id);
  const now = Date.now();
  const bot = bots.find((b) => b.id === picked) ?? bots[0];
  return (
    <Modal label={editing ? "Build a bot" : "Break Room"} width={1080} onClose={onClose}>
      {editing ? (
        <div className="room room-build">
          <BotBuilder
            initial={editing}
            isNew={!bots.some((b) => b.id === editing.id)}
            onCancel={() => setEditing(undefined)}
            onSave={(bot) => {
              onSave(bot);
              setPicked(bot.id);
              setEditing(undefined);
            }}
          />
        </div>
      ) : (
      <div className="room">
        <RoomHead staff={bots.filter((b) => b.status !== "fired").length} onBuild={() => setEditing(blankBot(newId("bot")))} onClose={onClose} />
        <div className="room-cols">
          <Roster bots={bots} projects={projects} now={now} picked={bot?.id} onPick={setPicked} />
          {bot ? (
            <BotDetail
              key={bot.id}
              bot={bot}
              bots={bots}
              projects={projects}
              now={now}
              onEdit={setEditing}
              onSave={onSave}
              onToast={onToast}
              onChat={() => onChat(bot.id)}
              onStatus={(s) => onStatus(bot.id, s)}
              onForget={() => {
                onForget(bot.id);
                setPicked(undefined);
              }}
              onOpenProject={onOpenProject}
            />
          ) : (
            <div className="room-detail centre dim">Nobody here. Build a bot.</div>
          )}
        </div>
      </div>
      )}
    </Modal>
  );
}

function RoomHead({ staff, onBuild, onClose }: { staff: number; onBuild: () => void; onClose: () => void }) {
  return (
    <div className="room-head">
      <img className="room-face" src={MARK} alt="" width={44} height={44} />
      <span className="col gap2 grow">
        <span className="disp it hall-title">Break Room</span>
        <span className="small dim">
          {staff} on staff · click anyone to see what they're up to
        </span>
      </span>
      <button type="button" className="btn-hot" onClick={onBuild}>
        + Build a bot
      </button>
      <button type="button" className="close" aria-label="Close" onClick={onClose}>
        ×
      </button>
    </div>
  );
}

function Roster({ bots, projects, now, picked, onPick }: { bots: Bot[]; projects: Project[]; now: number; picked?: string; onPick: (id: string) => void }) {
  return (
    <nav className="room-roster scrolly" aria-label="Your bots">
      {GROUPS.map((g) => {
        const list = bots.filter((b) => groupOf(b, projects) === g.id);
        if (!list.length && !g.empty) return null;
        return (
          <section key={g.id} className="col gap2">
            <h3 className="room-group">
              <span className="dot" style={{ background: g.dot }} />
              {g.label} <span className="dim2">{list.length}</span>
            </h3>
            {list.length === 0 && <p className="small dim2 it room-empty">{g.empty}</p>}
            {list.map((b) => (
              <RosterRow key={b.id} bot={b} on={b.id === picked} line={doing(b, projects, now, bots).head} onPick={() => onPick(b.id)} />
            ))}
          </section>
        );
      })}
    </nav>
  );
}

function RosterRow({ bot, on, line, onPick }: { bot: Bot; on: boolean; line: string; onPick: () => void }) {
  return (
    <button type="button" className={`room-row${on ? " on" : ""}${bot.status === "fired" ? " fired" : ""}`} onClick={onPick}>
      <BotPortrait look={bot.look} size={38} />
      <span className="col gap2 grow">
        <span className="row gap6">
          <span className="strong ellipsis">{bot.name}</span>
          <span className="tiny dim2">{botModelName(bot)}</span>
        </span>
        <span className="small dim ellipsis">{line}</span>
      </span>
    </button>
  );
}
