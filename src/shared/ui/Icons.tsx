import { STATUS_COLOR } from "../../features/crew/crew";
import { MARK } from "./Brand";
import { BotPortrait } from "../../features/bots/BotPortrait";
import type { BotLook } from "../../features/bots/bots";
import { folderColor } from "../format";
import type { HelperStatus, Provider } from "../types";

export const PROVIDERS: Record<Provider, { label: string; color: string; tint: string; detail: string }> = {
  claude: { label: "Claude Code", color: "#B9A3F5", tint: "#B9A3F524", detail: "Anthropic's coding agent" },
  codex: { label: "Codex", color: "#6FD6A8", tint: "#6FD6A824", detail: "OpenAI's coding agent" },
};

const FLAME = "M12 2c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2.5-6 1 2 2 2.5 3 2.5 0-3.5-1-5.5.5-7.5z";
const CORE = "M12 11c.6 2 3 3 3 5.5a3 3 0 0 1-6 0c0-1.5 1-2 1.3-3 .5 1 .9 1.2 1.4 1.2 0-1.6-.4-2.6.3-3.7z";

/** A working flame, flickering in the floor's rage colour. */
export function Flame({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <svg className="flick" width={size} height={size} viewBox="0 0 24 24" style={{ filter: `drop-shadow(0 0 3px ${color})` }} aria-hidden>
      <path d={FLAME} fill={color} />
      <path d={CORE} fill="#FFE08A" />
    </svg>
  );
}

export function GreyFlame({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d={FLAME} fill="#5A4F43" />
    </svg>
  );
}

/** Something failed and the foreman wants the boss: an angry red flame with a "!". */
export function AngryFlame({ size = 16 }: { size?: number }) {
  return (
    <svg className="rage" width={size} height={size} viewBox="0 0 24 24" style={{ overflow: "visible" }} aria-hidden>
      <path d={FLAME} fill="#FF1F3D" />
      <path d="M12 9.5c.8 2.4 3.6 3.6 3.6 6.6a3.6 3.6 0 0 1-7.2 0c0-1.8 1.2-2.4 1.6-3.6.6 1.2 1 1.4 1.7 1.4 0-1.9-.5-3.1.3-4.4z" fill="#FF9F1C" />
      <path d="M12 12.2v3.2M12 18.2v.2" stroke="#FFF8EE" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

const STILL_PATH: Partial<Record<HelperStatus, string>> = {
  done: "M8 12.5l3 3 5-6",
  home: "M10 9v6M14 9v6",
  promoted: "M12 6.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z",
  slipped: "M8 9h8v6H8z",
};

/** A helper's status as a shape, so it never rests on colour alone. */
export function StatusIcon({ status, rage, size = 16 }: { status: HelperStatus; rage: string; size?: number }) {
  if (status === "working") return <Flame color={rage} size={size} />;
  if (status === "failed") return <AngryFlame size={size} />;
  if (status === "home") return <GreyFlame size={size} />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="10" fill={STATUS_COLOR[status]} />
      <path d={STILL_PATH[status] ?? ""} stroke="#0A0908" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Each agent's own mark (from Simple Icons, CC0; the marks belong to Anthropic and OpenAI), shown
 * only to say which agent a foreman runs on. Codex is OpenAI's, so it wears OpenAI's mark.
 */
const AGENT_MARK: Record<Provider, { d: string; color: string }> = {
  claude: { d: "m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z", color: "#D97757" },
  codex: { d: "M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z", color: "#F5EFE6" },
};

export function AgentLogo({ provider, size = 14 }: { provider: Provider; size?: number }) {
  const mark = AGENT_MARK[provider];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="flex-none">
      <path d={mark.d} fill={mark.color} />
    </svg>
  );
}

const AVATAR_COLORS = ["#F5A030", "#7FB0FF", "#6FD6A8", "#B9A3F5", "#FF7AA8", "#F5C542", "#5FD3E0", "#FF8F6B"] as const;
const HARD_HAT = "M5 13.5a7 7 0 0 1 14 0zM4.5 13h15a1.5 1.5 0 0 1 0 3h-15a1.5 1.5 0 0 1 0-3zM11 5.6h2v4h-2z";
/** The presence dot on a helper's avatar, chat-app style: busy, done, failed, gone home. */
const PRESENCE: Record<HelperStatus, string> = { working: "", done: "#6FD6A8", failed: "#FF3D3D", home: "#857B6F", promoted: "#F2C94C", slipped: "#5A4F43" };

/** The same colour for the same helper every time, so a face is recognised across the app. */
function avatarColor(name: string): string {
  let hash = 11;
  for (const ch of name) hash = (Math.imul(hash, 31) + (ch.codePointAt(0) ?? 0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
}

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

/** The foreman's face: the angry factory, ringed in their agent's colour. */
/** The factory face; with a heat (0 calm to 3 boiling) it reddens and glows to match the floor. */
export function ForemanAvatar({ provider, size = 32, heat }: { provider: Provider; size?: number; heat?: number }) {
  return (
    <span className={`avatar foreman${heat == null ? "" : ` heat-${heat}`}`} style={{ width: size, height: size, borderColor: `${AGENT_MARK[provider].color}88` }} aria-hidden>
      <img src={MARK} alt="" width={size} height={size} draggable={false} />
    </span>
  );
}

export function Stroke({ d, size = 16, width = 2 }: { d: string; size?: number; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export const ICON = {
  chevron: "M9 6l6 6-6 6",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  send: "M12 19V5M6 11l6-6 6 6",
  image: "M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM9 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM21 16l-5-5-9 9",
  folder: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  lines: "M4 6h16M4 12h10M4 18h7",
  branch: "M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9",
  floor: "M4 14a8 8 0 0 1 16 0zM2 14h20M7 20h10",
  soundOn: "M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14",
  soundOff: "M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  server: "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  repo: "M5 4.5A2.5 2.5 0 0 1 7.5 2H19v16H7.5A2.5 2.5 0 0 0 5 20.5zM5 20.5A2.5 2.5 0 0 0 7.5 23H19v-5",
  lock: "M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3",
  download: "M12 3v12M7 10l5 5 5-5M4 20h16",
  award: "M12 2.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM8.6 13.4 7 21.5l5-2.8 5 2.8-1.6-8.1",
  worktree: "M6 7.5v2a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-2M12 11.5v5M12 21.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
};

/** A filled folder in the project's own colour; an empty name is the grey of a chat with no folder. */
export function FolderMark({ name, size = 12 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="flex-none">
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" fill={folderColor(name)} />
    </svg>
  );
}
