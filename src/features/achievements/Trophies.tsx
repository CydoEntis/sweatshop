import { useEffect, useRef, useState } from "react";
import { ACHIEVEMENTS, fraction, GROUPS, TIER_POINTS, type Achievement, type Group, type Progress, type Tier } from "./achievements";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { errorText, openShare, saveCard } from "../../shared/api";
import { drawCard, SHARE_SITES, shareText } from "./share";
import { MARK } from "../../shared/ui/Brand";
import { Modal } from "../../shared/ui/Dialogs";

export const TIER_COLOR: Record<Tier, string> = { bronze: "#D08A4E", silver: "#C9D1D9", gold: "#F2C94C", legendary: "#FF2A1F", mythic: "#C77DFF" };
export const TIER_NAME: Record<Tier, string> = { bronze: "Bronze", silver: "Silver", gold: "Gold", legendary: "Legendary", mythic: "Mythic" };

const HEX = "M16 1.8 28.6 9v14L16 30.2 3.4 23V9Z";

/** A hex medal in the tier's metal with a trophy on it; a dark one with a padlock while locked. */
export function Medal({ tier, locked, size = 34 }: { tier: Tier; locked?: boolean; size?: number }) {
  const c = TIER_COLOR[tier];
  const id = `medal-${tier}`;
  if (locked)
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path d={HEX} fill="#1f1a16" stroke="#3a322b" strokeWidth="1.6" strokeLinejoin="round" />
        <rect x="11.5" y="15" width="9" height="7.5" rx="1.5" fill="#4a4038" />
        <path d="M13.2 15v-2.2a2.8 2.8 0 0 1 5.6 0V15" fill="none" stroke="#4a4038" strokeWidth="1.8" />
      </svg>
    );
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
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
    </svg>
  );
}

const GROUP_LINE: Record<Group, string> = {
  "Starting out": "Your first days on the floor.",
  Rage: "Yell at the foreman until something happens.",
  Streaks: "Stay mad. Politeness breaks the streak.",
  HR: "Shut-ups, pink slips and firings.",
  Bots: "Build them, chat with them, fire them.",
  "The grind": "Orders, tokens and hours. It adds up.",
  Insane: "Mythic. Months of rage, or one perfect run. Post it if you get one.",
  Hidden: "Nobody tells you how to get these.",
};

const TIERS: Tier[] = ["bronze", "silver", "gold", "legendary", "mythic"];
const dateOf = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const isToday = (t: number) => new Date(t).toDateString() === new Date().toDateString();
const fmt = (n: number) => n.toLocaleString("en-US");

function Card({ a, progress }: { a: Achievement; progress: Progress }) {
  const at = progress.unlocked[a.id];
  const secret = a.hidden && !at;
  const part = at ? undefined : fraction(a, progress);
  return (
    <li className={`trophy${at ? " got" : ""}`} style={{ ["--tier" as string]: TIER_COLOR[a.tier] }}>
      <span className="row gap12">
        <Medal tier={a.tier} locked={!at} size={56} />
        <span className="col gap2">
          <span className="trophy-name">{secret ? "???" : a.name}</span>
          <span className="small strong trophy-tier">
            {TIER_NAME[a.tier]} · +{fmt(TIER_POINTS[a.tier])}
          </span>
        </span>
      </span>
      <span className="small dim trophy-desc">{secret ? "Keep raging to find out." : a.desc}</span>
      {at ? (
        <span className="row gap8">
          <span className="small trophy-when grow">✓ {isToday(at) ? "Unlocked today" : `Unlocked ${dateOf(at)}`}</span>
          <ShareButton a={a} at={at} />
        </span>
      ) : part != null && part > 0 && a.goal ? (
        <span className="row gap8">
          <span className="trophy-bar grow">
            <span style={{ width: `${(part * 100).toFixed(1)}%` }} />
          </span>
          <span className="mono tiny dim2">
            {fmt(progress.counts[a.goal.counter])} of {fmt(a.goal.n)}
          </span>
        </span>
      ) : null}
    </li>
  );
}

/** How long a "Copied" or "Saved" note stays before the menu closes. */
const DONE_MS = 1400;

/** Share an earned achievement: its card as a picture, the words, or a post on a social site. */
function ShareButton({ a, at }: { a: Achievement; at: number }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string>();
  const box = useRef<HTMLSpanElement>(null);
  const medal = useRef<HTMLSpanElement>(null);
  const text = shareText(a, TIER_NAME[a.tier]);

  useEffect(() => {
    if (!open) return;
    const shut = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !box.current?.contains(e.target)) setOpen(false);
    };
    window.addEventListener("pointerdown", shut);
    return () => window.removeEventListener("pointerdown", shut);
  }, [open]);

  const done = (words: string) => {
    setNote(words);
    window.setTimeout(() => {
      setNote(undefined);
      setOpen(false);
    }, DONE_MS);
  };
  const card = () =>
    drawCard({ a, tier: a.tier, tierName: TIER_NAME[a.tier], color: TIER_COLOR[a.tier], points: TIER_POINTS[a.tier], at, medalSvg: medal.current?.innerHTML ?? "", logo: MARK });
  const attempt = (job: () => Promise<string | undefined>) => () =>
    void job().then(
      (words) => words && done(words),
      (e: unknown) => setNote(`Couldn't: ${errorText(e)}`),
    );

  const copyPicture = attempt(async () => {
    const png = await card();
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return "Picture copied. Paste it into a post.";
  });
  const savePicture = attempt(async () => {
    const png = await card();
    const path = await saveDialog({ title: "Save the achievement card", defaultPath: `sweatshop-${a.id}.png`, filters: [{ name: "PNG picture", extensions: ["png"] }] });
    if (!path) return undefined;
    await saveCard(new Uint8Array(await png.arrayBuffer()), path);
    return "Saved.";
  });
  const copyText = attempt(async () => {
    await navigator.clipboard.writeText(text);
    return "Words copied.";
  });

  return (
    <span className="share-wrap" ref={box}>
      <span ref={medal} hidden>
        <Medal tier={a.tier} size={300} />
      </span>
      <button type="button" className="share-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        Share
      </button>
      {open && (
        <div className="pop-menu share-menu" role="menu" aria-label={`Share ${a.name}`}>
          <button type="button" role="menuitem" className="menu-item" onClick={copyPicture}>
            Copy the card as a picture
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={savePicture}>
            Save the card…
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={copyText}>
            Copy the words
          </button>
          <span className="menu-gap" role="separator" />
          {SHARE_SITES.map((site) => (
            <button key={site.id} type="button" role="menuitem" className="menu-item" onClick={attempt(async () => (await openShare(site.url(text, `Unlocked "${a.name}" in Sweatshop`)), `Opened ${site.name}. Paste the picture in too.`))}>
              Post on {site.name}
            </button>
          ))}
          {note && <span className="share-note">{note}</span>}
        </div>
      )}
    </span>
  );
}

type Filter = "all" | "got" | "locked";

export function TrophiesDialog({ progress, onClose }: { progress: Progress; onClose: () => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const has = (a: Achievement) => Boolean(progress.unlocked[a.id]);
  const got = ACHIEVEMENTS.filter(has);
  const points = got.reduce((n, a) => n + TIER_POINTS[a.tier], 0);
  const allPoints = ACHIEVEMENTS.reduce((n, a) => n + TIER_POINTS[a.tier], 0);
  const today = got.filter((a) => isToday(progress.unlocked[a.id]!));
  const next = ACHIEVEMENTS.filter((a) => !has(a) && !a.hidden)
    .map((a) => ({ a, part: fraction(a, progress) ?? 0 }))
    .filter((x) => x.part > 0)
    .sort((x, y) => y.part - x.part)[0];
  const shown = (a: Achievement) => (filter === "all" ? true : filter === "got" ? has(a) : !has(a));
  return (
    <Modal label="Achievements" width={1100} onClose={onClose}>
      <div className="ach">
        <div className="ach-hero">
          <span className="col gap4">
            <span className="ach-kicker">Achievements</span>
            <span className="disp it ach-count">
              {got.length} of {ACHIEVEMENTS.length}
            </span>
            <span className="mono small dim">
              {fmt(points)} / {fmt(allPoints)} pts
            </span>
          </span>
          <span className="row gap8">
            {TIERS.map((t) => {
              const all = ACHIEVEMENTS.filter((a) => a.tier === t);
              return (
                <span key={t} className="ach-tier">
                  <span className="mono strong" style={{ color: TIER_COLOR[t] }}>
                    {all.filter(has).length} / {all.length}
                  </span>
                  <span className="tiny dim">{TIER_NAME[t]}</span>
                </span>
              );
            })}
          </span>
          <span className="grow" />
          {next && (
            <span className="ach-next">
              <Medal tier={next.a.tier} locked size={40} />
              <span className="col gap2 grow">
                <span className="ach-kicker dim2">Closest next</span>
                <span className="strong">{next.a.name}</span>
                <span className="small dim">{next.a.desc}</span>
                <span className="trophy-bar">
                  <span style={{ width: `${(next.part * 100).toFixed(1)}%` }} />
                </span>
              </span>
            </span>
          )}
          <button type="button" className="close ach-close" aria-label="Close achievements" onClick={onClose}>
            ×
          </button>
          <span className="ach-bar" aria-label={`${got.length} of ${ACHIEVEMENTS.length} unlocked`}>
            <span style={{ width: `${((got.length / ACHIEVEMENTS.length) * 100).toFixed(1)}%` }} />
          </span>
        </div>
        <div className="ach-body scrolly">
          <div className="row gap12 wrap">
            <div className="seg" role="radiogroup" aria-label="Show">
              {(
                [
                  ["all", "All"],
                  ["got", "Unlocked"],
                  ["locked", "Locked"],
                ] as [Filter, string][]
              ).map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={filter === id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>
                  {label}
                </button>
              ))}
            </div>
            {today.length > 0 && (
              <span className="row gap6 wrap">
                <span className="small dim2">Today:</span>
                {today.map((a) => (
                  <span key={a.id} className="ach-chip" style={{ color: TIER_COLOR[a.tier] }}>
                    {a.name}
                  </span>
                ))}
              </span>
            )}
          </div>
          {GROUPS.map((g) => {
            const all = ACHIEVEMENTS.filter((a) => a.group === g);
            const list = all.filter(shown);
            if (!list.length) return null;
            return (
              <section key={g} className="col gap10">
                <h3 className="ach-group">
                  <span className="disp it">{g}</span>
                  <span className="mono small dim2">
                    {all.filter(has).length} / {all.length}
                  </span>
                  <span className="small dim">{GROUP_LINE[g]}</span>
                </h3>
                <ul className="trophy-list">
                  {list.map((a) => (
                    <Card key={a.id} a={a} progress={progress} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

/** The card that drops in when something is earned. */
export function Unlocked({ a, onOpen }: { a: Achievement; onOpen: () => void }) {
  return (
    <button type="button" className={`unlocked tier-${a.tier}`} style={{ ["--tier" as string]: TIER_COLOR[a.tier] }} onClick={onOpen} aria-live="polite">
      <Medal tier={a.tier} size={40} />
      <span className="col gap2">
        <span className="unlocked-kicker">Achievement unlocked</span>
        <span className="disp it unlocked-name">{a.name}</span>
        <span className="small dim">{a.desc}</span>
      </span>
      <span className="mono unlocked-pts">+{TIER_POINTS[a.tier].toLocaleString("en-US")}</span>
    </button>
  );
}
