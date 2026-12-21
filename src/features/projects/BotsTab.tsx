import { proseLine } from "../../shared/format";
import type { Project } from "../../shared/types";
import type { MenuAt } from "../../shared/ui/ContextMenu";
import { ICON, Stroke } from "../../shared/ui/Icons";
import type { AlertKind } from "../alerts/notify";
import { BotPortrait } from "../bots/BotPortrait";
import { STATUS_WORD as BOT_STATUS, TAG_COLOR, type Bot } from "../bots/bots";
import { busyBots } from "./cards";
import { lastReply } from "./floor";
import { NewButton, SideHead, SideSection, UnreadDot } from "./SideBits";

const BOT_GROUPS: { id: Bot["status"]; label: string }[] = [
  { id: "bench", label: "On the bench" },
  { id: "hire", label: "Idle" },
  { id: "fired", label: "Fired" },
];

/** The Bots tab: the roster, each bot's chat, and the doors to the Break Room. */
export type BotsProps = {
  roster: Bot[];
  onChat: (botId: string) => void;
  onHall: () => void;
  onBuild: () => void;
  onMenu: (botId: string, at: MenuAt) => void;
};

export function BotsTab({
  projects,
  selectedId,
  roster,
  onChat,
  onHall,
  onBuild,
  onMenu,
  onHoverOut,
  unread,
}: BotsProps & {
  projects: Project[];
  selectedId?: string;
  unread: Record<string, AlertKind>;
  onHoverOut: () => void;
}) {
  const busy = busyBots(projects, roster);
  const selectedBot = projects.find((p) => p.id === selectedId)?.bot;
  return (
    <>
      <SideHead title="Bots" count={roster.length}>
        <button type="button" className="side-icon" aria-label="Open the Break Room" title="Break Room" onClick={onHall}>
          <Stroke d={ICON.floor} size={14} width={2.2} />
        </button>
        <NewButton label="Build a bot" onClick={onBuild}>
          Build
        </NewButton>
      </SideHead>
      <div className="scrolly side-scroll" onScroll={onHoverOut}>
        {roster.length === 0 && <p className="side-empty">No bots. Build one.</p>}
        {BOT_GROUPS.map((g) => {
          const items = roster.filter((b) => b.status === g.id);
          if (!items.length) return null;
          return (
            <SideSection key={g.id} label={g.label} head={g.label} count={items.length}>
              {items.map((b) => {
                const chat = projects.find((p) => p.bot === b.id);
                return (
                  <BotRow
                    key={b.id}
                    bot={b}
                    on={selectedBot === b.id}
                    busy={busy.has(b.id)}
                    said={chat && proseLine(lastReply(chat)?.text ?? "")}
                    unread={chat && unread[chat.id]}
                    onChat={() => onChat(b.id)}
                    onMenu={(at) => onMenu(b.id, at)}
                  />
                );
              })}
            </SideSection>
          );
        })}
      </div>
    </>
  );
}

function BotRow({ bot: b, on, busy, said, unread, onChat, onMenu }: { bot: Bot; on: boolean; busy: boolean; said?: string; unread?: AlertKind; onChat: () => void; onMenu: (at: MenuAt) => void }) {
  const fired = b.status === "fired";
  return (
    <button
      type="button"
      className={`bot-row${on ? " on" : ""}${fired ? " fired" : ""}`}
      title={fired ? `${b.name} is fired. Rehire them to chat.` : `Chat with ${b.name}`}
      onClick={onChat}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <span className="bot-row-face">
        <BotPortrait look={b.look} size={42} />
        {busy && <span className="bot-row-dot" aria-label="Busy" />}
      </span>
      <span className="col gap2 grow minw0">
        <span className="row gap6 minw0">
          {unread && <UnreadDot kind={unread} label="New" />}
          <span className="strong ellipsis">{b.name}</span>
          <span className="tiny" style={{ color: TAG_COLOR[b.tag] }}>
            {b.tag}
          </span>
        </span>
        <span className="tiny dim2 ellipsis">{busy ? "Working…" : said || (fired ? BOT_STATUS.fired : b.line)}</span>
      </span>
    </button>
  );
}
