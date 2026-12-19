import type { BotLook } from "../lib/bots";

/**
 * A bot's face, drawn from its look: a stand-in until the designer's art arrives, built from the
 * same parts (head, eyes, mouth, something on top, something held, paint, wear) so swapping the art
 * in later keeps every saved bot's look.
 */
export function BotPortrait({ look, raging = false, size = 96, round = false }: { look: BotLook; raging?: boolean; size?: number; round?: boolean }) {
  const paint = look.paint;
  const dark = "#0E0C0B";
  const head = HEAD[look.head] ?? BOX;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={`bot-portrait${round ? " round" : ""}${raging ? " raging" : ""}`} aria-hidden>
      <rect width="100" height="100" fill={raging ? "#2A0E0B" : "#1A1512"} />
      {raging && <rect width="100" height="100" fill="#FF2A1F" opacity="0.12" />}
      {/* Shoulders and a stripe of safety orange. */}
      <path d="M14 100 C16 80 30 74 50 74 C70 74 84 80 86 100 Z" fill={paint} stroke={dark} strokeWidth="2.5" />
      <path d="M22 88 C30 82 40 80 50 80 C60 80 70 82 78 88" fill="none" stroke="#FF8A1F" strokeWidth="4" />
      <rect x="44" y="66" width="12" height="10" fill="#3A332D" stroke={dark} strokeWidth="2" />
      <path d={head.d} fill={paint} stroke={dark} strokeWidth="3" strokeLinejoin="round" />
      {head.face && <path d={head.face} fill="#00000033" />}
      <Wear wear={look.wear} />
      <Eyes eyes={look.eyes} raging={raging} />
      <Mouth mouth={look.mouth} raging={raging} />
      <Top top={look.top} paint={paint} />
      <Holding holding={look.holding} />
      {raging && (
        <g fill="#F5EFE6" opacity="0.75">
          <circle cx="16" cy="20" r="5" />
          <circle cx="11" cy="12" r="3.5" />
          <circle cx="84" cy="20" r="5" />
          <circle cx="89" cy="12" r="3.5" />
        </g>
      )}
    </svg>
  );
}

const BOX: { d: string; face?: string } = { d: "M24 24 H76 Q80 24 80 28 V64 Q80 68 76 68 H24 Q20 68 20 64 V28 Q20 24 24 24 Z" };
const HEAD: Record<string, { d: string; face?: string }> = {
  Box: BOX,
  Tall: { d: "M30 14 H70 Q74 14 74 18 V66 Q74 70 70 70 H30 Q26 70 26 66 V18 Q26 14 30 14 Z" },
  "Old TV": { d: "M18 26 H82 Q86 26 86 30 V64 Q86 68 82 68 H18 Q14 68 14 64 V30 Q14 26 18 26 Z", face: "M22 32 H70 V62 H22 Z" },
  "Factory roof": { d: "M20 34 L34 22 V34 L48 22 V34 L62 22 V34 H80 V66 Q80 70 76 70 H24 Q20 70 20 66 Z" },
  Dome: { d: "M20 52 Q20 20 50 20 Q80 20 80 52 V64 Q80 69 75 69 H25 Q20 69 20 64 Z" },
  Bulb: { d: "M50 16 Q80 16 80 44 Q80 58 66 64 V70 H34 V64 Q20 58 20 44 Q20 16 50 16 Z" },
  "Oil can": { d: "M26 26 Q50 18 74 26 V66 Q50 72 26 66 Z M74 34 L86 28 L88 32 L76 40 Z" },
};

function Eyes({ eyes, raging }: { eyes: string; raging: boolean }) {
  const white = "#F5EFE6";
  const ink = "#0E0C0B";
  const brows = raging ? (
    <g stroke={ink} strokeWidth="3.5" strokeLinecap="round">
      <path d="M30 34 L44 39" />
      <path d="M70 34 L56 39" />
    </g>
  ) : null;
  switch (eyes) {
    case "Dead inside":
      return (
        <g>
          <rect x="30" y="40" width="14" height="8" rx="2" fill={ink} />
          <rect x="56" y="40" width="14" height="8" rx="2" fill={ink} />
          {brows}
        </g>
      );
    case "Panicked":
      return (
        <g>
          <circle cx="37" cy="44" r="8" fill={white} stroke={ink} strokeWidth="2" />
          <circle cx="63" cy="44" r="8" fill={white} stroke={ink} strokeWidth="2" />
          <circle cx="37" cy="44" r="2.5" fill={ink} />
          <circle cx="63" cy="44" r="2.5" fill={ink} />
          {brows}
        </g>
      );
    case "Barely awake":
    case "Tired":
      return (
        <g>
          <path d="M29 44 Q37 50 45 44 Z" fill={white} stroke={ink} strokeWidth="2" />
          <path d="M55 44 Q63 50 71 44 Z" fill={white} stroke={ink} strokeWidth="2" />
          <path d="M28 43 H46 M54 43 H72" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
          {eyes === "Tired" && <path d="M30 52 Q37 55 44 52 M56 52 Q63 55 70 52" stroke="#00000066" strokeWidth="2" fill="none" />}
          {brows}
        </g>
      );
    case "Flickering visor":
      return (
        <g>
          <rect x="26" y="38" width="48" height="12" rx="5" fill="#111" stroke={ink} strokeWidth="2" />
          <rect x="30" y="42" width="40" height="4" rx="2" fill={raging ? "#FF2A1F" : "#5FD3E0"} className="bot-flicker" />
        </g>
      );
    case "Cracked goggles":
    case "Cracked glasses":
    case "Monocle": {
      const both = eyes !== "Monocle";
      return (
        <g>
          <circle cx="37" cy="44" r="6" fill={white} />
          <circle cx="63" cy="44" r="6" fill={white} />
          <circle cx="37" cy="45" r="2.5" fill={ink} />
          <circle cx="63" cy="45" r="2.5" fill={ink} />
          {both && <circle cx="37" cy="44" r="9" fill="none" stroke={ink} strokeWidth={eyes === "Cracked goggles" ? 4 : 2.5} />}
          <circle cx="63" cy="44" r="9" fill="none" stroke={eyes === "Monocle" ? "#C9A227" : ink} strokeWidth={eyes === "Cracked goggles" ? 4 : 2.5} />
          {both && <path d="M46 44 H54" stroke={ink} strokeWidth="2.5" />}
          <path d="M60 37 L64 42 L61 46" stroke={ink} strokeWidth="1.5" fill="none" />
          {brows}
        </g>
      );
    }
    case "Twitching":
      return (
        <g>
          <circle cx="37" cy="44" r="7" fill={white} stroke={ink} strokeWidth="2" />
          <path d="M56 45 Q63 40 70 45 Z" fill={white} stroke={ink} strokeWidth="2" />
          <circle cx="37" cy="44" r="2.5" fill={ink} />
          <path d="M72 38 L76 36 M73 42 L78 42" stroke={ink} strokeWidth="1.5" />
          {brows}
        </g>
      );
    case "Pixel":
      return (
        <g fill={raging ? "#FF2A1F" : "#6FD6A8"}>
          <rect x="31" y="40" width="4" height="4" />
          <rect x="35" y="40" width="4" height="4" />
          <rect x="31" y="44" width="4" height="4" />
          <rect x="35" y="44" width="4" height="4" />
          <rect x="61" y="40" width="4" height="4" />
          <rect x="65" y="40" width="4" height="4" />
          <rect x="61" y="44" width="4" height="4" />
          <rect x="65" y="44" width="4" height="4" />
        </g>
      );
    default:
      return (
        <g>
          <circle cx="37" cy="44" r="6" fill={white} stroke={ink} strokeWidth="2" />
          <circle cx="63" cy="44" r="6" fill={white} stroke={ink} strokeWidth="2" />
          <circle cx="37" cy="44" r="2.5" fill={ink} />
          <circle cx="63" cy="44" r="2.5" fill={ink} />
          {brows}
        </g>
      );
  }
}

function Mouth({ mouth, raging }: { mouth: string; raging: boolean }) {
  const ink = "#0E0C0B";
  if (raging)
    return (
      <g>
        <path d="M36 56 H64 V64 H36 Z" fill="#5A1410" stroke={ink} strokeWidth="2.5" />
        <path d="M40 56 V60 M46 56 V60 M52 56 V60 M58 56 V60 M40 64 V61 M46 64 V61 M52 64 V61 M58 64 V61" stroke="#F5EFE6" strokeWidth="2" />
      </g>
    );
  switch (mouth) {
    case "Forced smile":
      return (
        <g>
          <path d="M34 56 Q50 66 66 56 V58 Q50 70 34 58 Z" fill="#F5EFE6" stroke={ink} strokeWidth="2" />
          <path d="M42 59 V63 M50 60 V65 M58 59 V63" stroke={ink} strokeWidth="1.5" />
        </g>
      );
    case "Frown":
      return <path d="M38 62 Q50 54 62 62" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />;
    case "Wobbly":
      return <path d="M36 60 Q40 56 44 60 T52 60 T60 60 T66 59" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />;
    case "Toothpick":
      return (
        <g>
          <path d="M38 60 H58" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          <path d="M56 60 L72 55" stroke="#E2C48F" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      );
    case "Pursed":
      return <circle cx="50" cy="59" r="3" fill={ink} />;
    case "Sighing":
      return (
        <g>
          <ellipse cx="50" cy="60" rx="5" ry="3.5" fill={ink} />
          <path d="M58 58 Q64 54 70 58" fill="none" stroke="#F5EFE6" strokeWidth="1.5" opacity="0.6" />
        </g>
      );
    case "Beak":
      return <path d="M44 54 L56 54 L50 63 Z" fill="#F5A030" stroke={ink} strokeWidth="2" strokeLinejoin="round" />;
    default:
      return (
        <g>
          <rect x="38" y="56" width="24" height="8" rx="2" fill="#2A2420" stroke={ink} strokeWidth="2" />
          <path d="M43 56 V64 M48 56 V64 M53 56 V64 M58 56 V64" stroke="#5A4F43" strokeWidth="1.5" />
        </g>
      );
  }
}

function Top({ top, paint }: { top: string; paint: string }) {
  const ink = "#0E0C0B";
  switch (top) {
    case "Dented hard hat":
      return (
        <g>
          <path d="M22 26 Q22 8 50 8 Q78 8 78 26 Z" fill="#F5C542" stroke={ink} strokeWidth="2.5" />
          <rect x="16" y="24" width="68" height="6" rx="3" fill="#F5C542" stroke={ink} strokeWidth="2.5" />
          <path d="M48 12 L52 16 L48 20" stroke={ink} strokeWidth="2" fill="none" />
        </g>
      );
    case "Propeller cap":
      return (
        <g>
          <path d="M28 26 Q28 12 50 12 Q72 12 72 26 Z" fill="#B8433B" stroke={ink} strokeWidth="2.5" />
          <path d="M28 22 H72" stroke="#3F6FB5" strokeWidth="4" />
          <path d="M50 12 V6" stroke={ink} strokeWidth="2" />
          <path d="M38 5 Q50 1 62 5 Q50 9 38 5 Z" fill="#F5C542" stroke={ink} strokeWidth="1.5" className="bot-spin" />
        </g>
      );
    case "Smokestack":
      return (
        <g>
          <rect x="44" y="8" width="12" height="18" fill="#3A332D" stroke={ink} strokeWidth="2.5" />
          <circle cx="54" cy="5" r="3.5" fill="#B3A899" />
          <circle cx="60" cy="2" r="2.5" fill="#857B6F" />
        </g>
      );
    case "Cowboy hat":
      return (
        <g>
          <path d="M14 26 Q50 34 86 26 Q80 30 50 32 Q20 30 14 26 Z" fill="#7A4A26" stroke={ink} strokeWidth="2.5" />
          <path d="M32 26 Q30 8 50 10 Q70 8 68 26 Z" fill="#8B5A30" stroke={ink} strokeWidth="2.5" />
          <path d="M32 22 Q50 26 68 22" stroke="#B8433B" strokeWidth="3" />
        </g>
      );
    case "Headset":
      return (
        <g fill="none" stroke={ink} strokeWidth="3">
          <path d="M18 42 Q18 14 50 14 Q82 14 82 42" />
          <rect x="12" y="38" width="9" height="14" rx="3" fill="#2A2420" />
          <rect x="79" y="38" width="9" height="14" rx="3" fill="#2A2420" />
          <path d="M16 52 Q18 64 34 62" />
        </g>
      );
    case "Bent antenna":
      return (
        <g>
          <path d="M50 24 V14 L58 8" stroke={ink} strokeWidth="2.5" fill="none" />
          <circle cx="59" cy="7" r="3.5" fill="#FF5A1F" stroke={ink} strokeWidth="1.5" />
        </g>
      );
    case "Coin slot":
      return <rect x="42" y="27" width="16" height="4" rx="2" fill={ink} />;
    case "Ear tufts":
      return (
        <g fill={paint} stroke={ink} strokeWidth="2.5" strokeLinejoin="round">
          <path d="M24 26 L22 10 L36 22 Z" />
          <path d="M76 26 L78 10 L64 22 Z" />
        </g>
      );
    case "Bandage":
      return (
        <g>
          <rect x="54" y="26" width="18" height="6" rx="2" fill="#E8D8C0" stroke={ink} strokeWidth="1.5" transform="rotate(-20 63 29)" />
        </g>
      );
    case "Welding mask":
      return (
        <g>
          <path d="M22 30 Q22 12 50 12 Q78 12 78 30 Z" fill="#3A332D" stroke={ink} strokeWidth="2.5" />
          <rect x="34" y="20" width="32" height="6" rx="2" fill="#5FD3E0" opacity="0.6" />
        </g>
      );
    default:
      return null;
  }
}

function Holding({ holding }: { holding: string }) {
  const ink = "#0E0C0B";
  switch (holding) {
    case "Loose tie":
      return <path d="M47 76 L53 76 L55 92 L50 98 L45 92 Z" fill="#B8433B" stroke={ink} strokeWidth="2" transform="rotate(8 50 86)" />;
    case "Name badge":
      return (
        <g>
          <rect x="58" y="82" width="16" height="10" rx="2" fill="#F5EFE6" stroke={ink} strokeWidth="1.5" />
          <path d="M61 87 H71" stroke="#B8433B" strokeWidth="2" />
        </g>
      );
    case "Coffee mug":
      return (
        <g>
          <rect x="66" y="80" width="14" height="14" rx="2" fill="#F5EFE6" stroke={ink} strokeWidth="2" />
          <path d="M80 83 Q86 87 80 91" fill="none" stroke={ink} strokeWidth="2" />
          <path d="M70 76 Q72 72 70 68 M75 76 Q77 72 75 68" stroke="#B3A899" strokeWidth="1.5" fill="none" />
        </g>
      );
    case "Clipboard":
      return (
        <g>
          <rect x="64" y="78" width="18" height="22" rx="2" fill="#C49A5A" stroke={ink} strokeWidth="2" />
          <rect x="67" y="82" width="12" height="14" fill="#F5EFE6" />
          <path d="M69 86 H77 M69 90 H75" stroke={ink} strokeWidth="1.2" />
        </g>
      );
    case "Wrench":
      return <path d="M62 98 L74 78 M70 74 A6 6 0 1 0 79 80 L75 79 L73 76 Z" stroke="#B3A899" strokeWidth="4" fill="none" strokeLinecap="round" />;
    case "Coin":
      return (
        <g>
          <circle cx="72" cy="86" r="7" fill="#F5C542" stroke={ink} strokeWidth="2" />
          <path d="M72 82 V90" stroke="#8B6A10" strokeWidth="2" />
        </g>
      );
    case "Manual":
      return (
        <g>
          <rect x="60" y="80" width="20" height="16" rx="1" fill="#3F6FB5" stroke={ink} strokeWidth="2" />
          <path d="M64 85 H76" stroke="#F5EFE6" strokeWidth="1.5" />
        </g>
      );
    case "Bandana":
      return <path d="M34 76 Q50 84 66 76 L58 90 L50 86 L42 90 Z" fill="#B8433B" stroke={ink} strokeWidth="2" />;
    case "Thumbs up":
      return (
        <g>
          <rect x="68" y="82" width="12" height="12" rx="3" fill="#F5EFE6" stroke={ink} strokeWidth="2" />
          <rect x="70" y="72" width="5" height="12" rx="2.5" fill="#F5EFE6" stroke={ink} strokeWidth="2" />
        </g>
      );
    default:
      return null;
  }
}

function Wear({ wear }: { wear: string }) {
  if (wear === "Worn") return <path d="M70 30 L74 34" stroke="#00000055" strokeWidth="1.5" />;
  return (
    <g stroke="#00000066" strokeWidth="1.5" fill="none">
      <path d="M26 30 L30 36 L28 40" />
      <path d="M72 58 L76 62" />
      {wear === "Wrecked" && (
        <>
          <path d="M60 26 L56 34 L62 38 L58 44" />
          <circle cx="30" cy="60" r="2" fill="#00000066" />
          <path d="M76 36 Q80 40 78 46" stroke="#5FD3E0" strokeWidth="1" opacity="0.6" />
        </>
      )}
      <path d="M78 34 Q82 38 80 44" stroke="#7FB0FF" strokeWidth="2" opacity="0.7" />
    </g>
  );
}
