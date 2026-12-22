import { BotPortrait } from "../bots/BotPortrait";
import type { BotLook } from "../bots/bots";
import { pickByName } from "../../shared/format";
import type { HelperStatus } from "../../shared/types";
import { AngryFlame, FLAME, Flame, Glyph, GreyFlame } from "../../shared/ui/Icons";
import { STATUS_COLOR } from "./crew";

const STILL_PATH: Partial<Record<HelperStatus, string>> = {
  done: "M8 12.5l3 3 5-6",
  home: "M10 9v6M14 9v6",
  stopped: "M12 7.5v5.5M12 16.2v.1",
  promoted: "M12 6.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z",
  slipped: "M8 9h8v6H8z",
};

/** A helper's status as a shape, so it never rests on colour alone. */
export function StatusIcon({ status, rage, size = 16 }: { status: HelperStatus; rage: string; size?: number }) {
  if (status === "working") return <Flame color={rage} size={size} />;
  if (status === "failed") return <AngryFlame size={size} />;
  if (status === "home") return <GreyFlame size={size} />;
  return (
    <Glyph size={size}>
      <circle cx="12" cy="12" r="10" fill={STATUS_COLOR[status]} />
      <path d={STILL_PATH[status] ?? ""} stroke="#0A0908" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Glyph>
  );
}

const AVATAR_COLORS = ["#F5A030", "#7FB0FF", "#6FD6A8", "#B9A3F5", "#FF7AA8", "#F5C542", "#5FD3E0", "#FF8F6B"] as const;
const HARD_HAT = "M5 13.5a7 7 0 0 1 14 0zM4.5 13h15a1.5 1.5 0 0 1 0 3h-15a1.5 1.5 0 0 1 0-3zM11 5.6h2v4h-2z";
/** The presence dot on a helper's avatar, chat-app style: busy, done, failed, gone home. */
const PRESENCE: Record<HelperStatus, string> = { working: "", done: "#6FD6A8", failed: "#FF3D3D", home: "#857B6F", stopped: "#FF9F1C", promoted: "#F2C94C", slipped: "#5A4F43" };

/** The same colour for the same helper every time, so a face is recognised across the app. */
const avatarColor = (name: string) => pickByName(name, AVATAR_COLORS, 11);

/** A helper's face: a hard hat on their own colour, with a dot for how they're doing. Working dots take the floor's rage colour. */
export function HelperAvatar({ badge, status, rage, size = 18, look }: { badge: string; status: HelperStatus; rage: string; size?: number; look?: BotLook }) {
  const dot = status === "working" ? rage : PRESENCE[status];
  const ring = Math.max(5, Math.round(size * 0.34));
  return (
    <span
      className={`avatar${look ? " bot" : ""}${status === "working" ? " live" : ""}${status === "slipped" || status === "home" ? " off" : ""}`}
      style={{ width: size, height: size, background: look ? undefined : avatarColor(badge) }}
      aria-hidden
    >
      {look ? (
        <BotPortrait look={look} size={size} />
      ) : (
        <svg width={Math.round(size * 0.68)} height={Math.round(size * 0.68)} viewBox="0 0 24 24">
          <path d={HARD_HAT} fill="#0A0908" />
        </svg>
      )}
      <span className="presence" style={{ width: ring, height: ring, background: dot, color: dot }} />
    </span>
  );
}

/** A helper's face in the session: a bot's portrait, or the flame on its own tile. */
export function HelperTile({ look, size = 30 }: { look?: BotLook; size?: number }) {
  if (look) {
    return (
      <span className="avatar bot" style={{ width: size, height: size }} aria-hidden>
        <BotPortrait look={look} size={size} />
      </span>
    );
  }
  return (
    <span className="helper-tile" style={{ width: size, height: size }} aria-hidden>
      <svg width={Math.round(size * 0.58)} height={Math.round(size * 0.58)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
        <path d={FLAME} />
      </svg>
    </span>
  );
}
