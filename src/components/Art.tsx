import type { Provider } from "../lib/types";

type AvatarProps = { provider: Provider; fired?: boolean; crew?: boolean; size?: number };

/** A hard hat in the provider's colour; the crew wear a lighter one than the foreman. */
export function Avatar({ provider, fired = false, crew = false, size = 32 }: AvatarProps) {
  const classes = ["avatar", provider, fired && "fired", crew && "hand"].filter(Boolean).join(" ");
  return (
    <span className={classes} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 32 32" width={size * 0.7} height={size * 0.7}>
        <path d="M5.5 21.5C5.5 14 10 8.5 16 8.5S26.5 14 26.5 21.5z" fill="currentColor" />
        <path d="M13.5 8.9h5v12.6h-5z" fill="rgb(0 0 0 / 0.16)" />
        <rect x="2.5" y="20.5" width="27" height="4.5" rx="2.25" fill="currentColor" />
        <path d="M9 18c.4-3.4 2-5.9 4.3-7.2" stroke="rgb(0 0 0 / 0.18)" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden className="logo-mark">
      <rect width="40" height="40" rx="10" fill="var(--rage)" />
      <path d="M9 17h5l12-7v20l-12-7H9z" fill="#fff" />
      <path d="M12 23l2 7h3l-1.5-6.5" fill="#fff" />
      <path d="M30 15c2 3 2 7 0 10M33 12c3.5 4.5 3.5 11.5 0 16" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** The empty floor: a megaphone mid-shout. */
export function Megaphone() {
  return (
    <svg viewBox="0 0 420 260" className="megaphone" role="img" aria-label="A megaphone, shouting">
      <defs>
        <linearGradient id="cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff5a4a" />
          <stop offset="1" stopColor="#c81e17" />
        </linearGradient>
        <linearGradient id="bell" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3a3532" />
          <stop offset="1" stopColor="#25211f" />
        </linearGradient>
      </defs>
      <ellipse cx="190" cy="232" rx="150" ry="12" fill="rgb(0 0 0 / 0.35)" />
      <path d="M70 102h42l118-64v172l-118-64H70a14 14 0 0 1-14-14v-16a14 14 0 0 1 14-14z" fill="url(#cone)" />
      <path d="M112 102l118-64v40l-118 46z" fill="rgb(255 255 255 / 0.14)" />
      <ellipse cx="230" cy="124" rx="22" ry="88" fill="url(#bell)" />
      <ellipse cx="232" cy="124" rx="14" ry="72" fill="#151312" />
      <path d="M92 146l14 56a8 8 0 0 0 8 6h14a6 6 0 0 0 6-7l-12-55z" fill="#2b2725" />
      <rect x="40" y="108" width="22" height="32" rx="7" fill="#2b2725" />
      <g stroke="var(--rage)" strokeWidth="9" strokeLinecap="round" fill="none">
        <path d="M278 84c14 24 14 56 0 80" />
        <path d="M312 58c24 38 24 94 0 132" opacity="0.7" />
        <path d="M346 34c34 54 34 126 0 180" opacity="0.4" />
      </g>
    </svg>
  );
}
