import { STATUS_COLOR } from "../lib/crew";
import type { HelperStatus, Provider } from "../lib/types";

export const PROVIDERS: Record<Provider, { label: string; color: string; tint: string; detail: string }> = {
  claude: { label: "Claude Code", color: "#B9A3F5", tint: "#B9A3F524", detail: "Anthropic's coding agent" },
  codex: { label: "Codex", color: "#6FD6A8", tint: "#6FD6A824", detail: "OpenAI's coding agent" },
};

const FLAME = "M12 2c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2.5-6 1 2 2 2.5 3 2.5 0-3.5-1-5.5.5-7.5z";
const CORE = "M12 11c.6 2 3 3 3 5.5a3 3 0 0 1-6 0c0-1.5 1-2 1.3-3 .5 1 .9 1.2 1.4 1.2 0-1.6-.4-2.6.3-3.7z";

export function Logo({ color, size = 28, base = "#F5EFE6", smoke = "#857B6F" }: { color: string; size?: number; base?: string; smoke?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden>
      <circle cx="23" cy="3.5" r="1.6" fill={smoke} />
      <circle cx="26.5" cy="2" r="1.1" fill={smoke} />
      <path d="M3 27V13l7 5v-5l7 5v-5l4 3V6h4v21z" fill={color} />
      <rect x="2" y="26" width="26" height="2.5" rx="1.2" fill={base} />
    </svg>
  );
}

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

/** A hard hat in the provider's colour: the foreman's face. */
export function Hat({ provider, size = 30, eyes = true }: { provider: Provider; size?: number; eyes?: boolean }) {
  const { color, tint } = PROVIDERS[provider];
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden style={{ flex: "none" }}>
      <rect width="34" height="34" rx="9" fill={tint} />
      <path d="M8 17a9 9 0 0 1 18 0z" fill={color} />
      <rect x="6" y="16" width="22" height="3" rx="1.5" fill={color} />
      {eyes && (
        <>
          <circle cx="13" cy="24" r="1.7" fill={color} />
          <circle cx="21" cy="24" r="1.7" fill={color} />
        </>
      )}
    </svg>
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
  hat: "M4 14a8 8 0 0 1 16 0zM2 14h20",
  floor: "M4 14a8 8 0 0 1 16 0zM2 14h20M7 20h10",
  soundOn: "M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14",
  soundOff: "M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  server: "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  repo: "M5 4.5A2.5 2.5 0 0 1 7.5 2H19v16H7.5A2.5 2.5 0 0 0 5 20.5zM5 20.5A2.5 2.5 0 0 0 7.5 23H19v-5",
  lock: "M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3",
  download: "M12 3v12M7 10l5 5 5-5M4 20h16",
};

/** Reasoning effort as 1 to 4 flames. */
export function Flames({ count, color = "#FF9F1C" }: { count: number; color?: string }) {
  return (
    <span className="flames" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <svg key={i} width="9" height="11" viewBox="0 0 24 24">
          <path d={FLAME} fill={color} />
        </svg>
      ))}
    </span>
  );
}
