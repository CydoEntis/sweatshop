import { useState } from "react";
import { ACHIEVEMENTS, fraction, GROUPS, sameDay, standing, TIER_POINTS, type Achievement, type Group, type Progress, type Standing, type Tier } from "./achievements";
import { Modal } from "../../shared/ui/Dialogs";
import { Medal, TIER_COLOR, TIER_NAME } from "./Medal";
import { ShareButton } from "./ShareButton";
import { FriendsBoard } from "./FriendsBoard";
import type { Stats } from "../../shared/storage";

const GROUP_LINE: Record<Group, string> = {
  "Starting out": "Your first days on the floor.",
  Rage: "Yell at the foreman until something happens.",
  Streaks: "Stay mad. Politeness breaks the streak.",
  HR: "Shut-ups, pink slips and firings.",
  Bots: "Build them, chat with them, fire them.",
  Factory: "Tickets in, pull requests out, while you do something else.",
  "The grind": "Orders, tokens and hours. It adds up.",
  Insane: "Mythic. Months of rage, or one perfect run. Post it if you get one.",
  Hidden: "Nobody tells you how to get these.",
};

const TIERS: Tier[] = ["bronze", "silver", "gold", "legendary", "mythic"];

type Filter = "all" | "got" | "locked";
const FILTERS: [Filter, string][] = [
  ["all", "All"],
  ["got", "Unlocked"],
  ["locked", "Locked"],
];

const dateOf = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const fmt = (n: number) => n.toLocaleString("en-US");
const width = (part: number) => `${(part * 100).toFixed(1)}%`;
const tierStyle = (tier: Tier) => ({ ["--tier" as string]: TIER_COLOR[tier] });

/** A thin bar filled to `part` (0 to 1). */
function Bar({ part, className = "trophy-bar" }: { part: number; className?: string }) {
  return (
    <span className={className}>
      <span style={{ width: width(part) }} />
    </span>
  );
}

function Card({ a, progress }: { a: Achievement; progress: Progress }) {
  const at = progress.unlocked[a.id];
  const secret = a.hidden && !at;
  const part = at ? undefined : fraction(a, progress);
  return (
    <li className={`trophy${at ? " got" : ""}`} style={tierStyle(a.tier)}>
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
          <span className="small trophy-when grow">✓ {sameDay(at, new Date()) ? "Unlocked today" : `Unlocked ${dateOf(at)}`}</span>
          <ShareButton a={a} at={at} />
        </span>
      ) : part != null && part > 0 && a.goal ? (
        <span className="row gap8">
          <Bar part={part} className="trophy-bar grow" />
          <span className="mono tiny dim2">
            {fmt(progress.counts[a.goal.counter])} of {fmt(a.goal.n)}
          </span>
        </span>
      ) : null}
    </li>
  );
}

export function TrophiesDialog({ progress, stats, onClose }: { progress: Progress; stats: Stats; onClose: () => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [friends, setFriends] = useState(false);
  const has = (a: Achievement) => Boolean(progress.unlocked[a.id]);
  const shown = (a: Achievement) => (filter === "all" ? true : filter === "got" ? has(a) : !has(a));
  const stand = standing(progress, new Date());
  return (
    <Modal label="Achievements" width={1100} onClose={onClose}>
      <div className="ach">
        <Hero stand={stand} has={has} friends={friends} onFriends={() => setFriends(!friends)} onClose={onClose} />
        {friends ? (
          <div className="ach-body scrolly">
            <FriendsBoard progress={progress} stats={stats} />
          </div>
        ) : (
          <div className="ach-body scrolly">
            <div className="row gap12 wrap">
              <div className="seg" role="radiogroup" aria-label="Show">
                {FILTERS.map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={filter === id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>
                    {label}
                  </button>
                ))}
              </div>
              {stand.today.length > 0 && (
                <span className="row gap6 wrap">
                  <span className="small dim2">Today:</span>
                  {stand.today.map((a) => (
                    <span key={a.id} className="ach-chip" style={{ color: TIER_COLOR[a.tier] }}>
                      {a.name}
                    </span>
                  ))}
                </span>
              )}
            </div>
            {GROUPS.map((g) => (
              <GroupSection key={g} group={g} progress={progress} has={has} shown={shown} />
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

function Hero({ stand, has, friends, onFriends, onClose }: { stand: Standing; has: (a: Achievement) => boolean; friends: boolean; onFriends: () => void; onClose: () => void }) {
  const { got, next } = stand;
  return (
    <div className="ach-hero">
      <span className="col gap4">
        <span className="ach-kicker">Achievements</span>
        <span className="disp it ach-count">
          {got.length} of {ACHIEVEMENTS.length}
        </span>
        <span className="mono small dim">
          {fmt(stand.points)} / {fmt(stand.allPoints)} pts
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
            <Bar part={next.part} />
          </span>
        </span>
      )}
      <button type="button" className={`btn-light small-btn${friends ? " on" : ""}`} aria-pressed={friends} onClick={onFriends}>
        {friends ? "Back to achievements" : "Friends board"}
      </button>
      <button type="button" className="close ach-close" aria-label="Close achievements" onClick={onClose}>
        ×
      </button>
      <span className="ach-bar" aria-label={`${got.length} of ${ACHIEVEMENTS.length} unlocked`}>
        <span style={{ width: width(got.length / ACHIEVEMENTS.length) }} />
      </span>
    </div>
  );
}

function GroupSection({ group, progress, has, shown }: { group: Group; progress: Progress; has: (a: Achievement) => boolean; shown: (a: Achievement) => boolean }) {
  const all = ACHIEVEMENTS.filter((a) => a.group === group);
  const list = all.filter(shown);
  if (!list.length) return null;
  return (
    <section className="col gap10">
      <h3 className="ach-group">
        <span className="disp it">{group}</span>
        <span className="mono small dim2">
          {all.filter(has).length} / {all.length}
        </span>
        <span className="small dim">{GROUP_LINE[group]}</span>
      </h3>
      <ul className="trophy-list">
        {list.map((a) => (
          <Card key={a.id} a={a} progress={progress} />
        ))}
      </ul>
    </section>
  );
}

/** The card that drops in when something is earned. */
export function Unlocked({ a, onOpen }: { a: Achievement; onOpen: () => void }) {
  return (
    <button type="button" className={`unlocked tier-${a.tier}`} style={tierStyle(a.tier)} onClick={onOpen} aria-live="polite">
      <Medal tier={a.tier} size={40} />
      <span className="col gap2">
        <span className="unlocked-kicker">Achievement unlocked</span>
        <span className="disp it unlocked-name">{a.name}</span>
        <span className="small dim">{a.desc}</span>
      </span>
      <span className="mono unlocked-pts">+{fmt(TIER_POINTS[a.tier])}</span>
    </button>
  );
}
