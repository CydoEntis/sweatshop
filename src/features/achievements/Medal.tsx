import type { Tier } from "./achievements";

export const TIER_COLOR: Record<Tier, string> = { bronze: "#D08A4E", silver: "#C9D1D9", gold: "#F2C94C", legendary: "#FF2A1F", mythic: "#C77DFF" };
export const TIER_NAME: Record<Tier, string> = { bronze: "Bronze", silver: "Silver", gold: "Gold", legendary: "Legendary", mythic: "Mythic" };

const HEX = "M16 1.8 28.6 9v14L16 30.2 3.4 23V9Z";

/** A hex medal in the tier's metal with a trophy on it; a dark one with a padlock while locked. */
export function Medal({ tier, locked, size = 34 }: { tier: Tier; locked?: boolean; size?: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      {locked ? <Padlock /> : <Trophy tier={tier} />}
    </svg>
  );
}

function Padlock() {
  return (
    <>
      <path d={HEX} fill="#1f1a16" stroke="#3a322b" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="11.5" y="15" width="9" height="7.5" rx="1.5" fill="#4a4038" />
      <path d="M13.2 15v-2.2a2.8 2.8 0 0 1 5.6 0V15" fill="none" stroke="#4a4038" strokeWidth="1.8" />
    </>
  );
}

function Trophy({ tier }: { tier: Tier }) {
  const c = TIER_COLOR[tier];
  const id = `medal-${tier}`;
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c} />
          <stop offset="1" stopColor={c} stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <path d={HEX} fill={`url(#${id})`} stroke={c} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M16 4.2 26.4 10.2v11.6L16 27.8 5.6 21.8V10.2Z" fill="#00000022" />
      <path d="M11.5 9h9v4a4.5 4.5 0 0 1-9 0z" fill="#1a120b" />
      <path d="M11.5 10.2H9.4a2.6 2.6 0 0 0 2.6 3M20.5 10.2h2.1a2.6 2.6 0 0 1-2.6 3" fill="none" stroke="#1a120b" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M16 17.5v3M12.6 23.4h6.8l-1-2.9h-4.8z" fill="#1a120b" />
      {(tier === "legendary" || tier === "mythic") && <path d="M16 9.6l.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3z" fill="#FFF8EE" />}
      {/* Mythic wears a crown of flames over the hex. */}
      {tier === "mythic" && <path d="M9.5 6.2 11.6 3l1.6 2.4L16 1.2l2.8 4.2L20.4 3l2.1 3.2" fill="none" stroke="#FFF8EE" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />}
    </>
  );
}
