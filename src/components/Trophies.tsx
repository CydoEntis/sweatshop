import { useState } from "react";
import { ACHIEVEMENTS, fraction, GROUPS, TIER_POINTS, type Achievement, type Group, type Progress, type Tier } from "../lib/achievements";
import { Modal } from "./Dialogs";

export const TIER_COLOR: Record<Tier, string> = { bronze: "#D08A4E", silver: "#C9D1D9", gold: "#F2C94C", legendary: "#FF2A1F" };
const TIER_NAME: Record<Tier, string> = { bronze: "Bronze", silver: "Silver", gold: "Gold", legendary: "Legendary" };

/** A trophy, in the tier's colour; an empty outline while locked. */
export function Medal({ tier, locked, size = 34 }: { tier: Tier; locked?: boolean; size?: number }) {
  const c = locked ? "#4a4038" : TIER_COLOR[tier];
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M9 4h14v6a7 7 0 0 1-14 0z" fill={locked ? "none" : `${c}33`} stroke={c} strokeWidth="2" strokeLinejoin="round" />
      <path d="M9 6H5a4 4 0 0 0 4 5M23 6h4a4 4 0 0 1-4 5" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" />
      <path d="M16 17v5M11 27h10l-1.5-5h-7z" fill={locked ? "none" : c} stroke={c} strokeWidth="2" strokeLinejoin="round" />
      {tier === "legendary" && !locked && <path d="M16 6.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z" fill="#FFF8EE" />}
    </svg>
  );
}

const dateOf = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function Card({ a, progress }: { a: Achievement; progress: Progress }) {
  const at = progress.unlocked[a.id];
  const secret = a.hidden && !at;
  const part = at ? undefined : fraction(a, progress);
  return (
    <li className={`trophy${at ? " got" : ""}`} style={at ? { ["--tier" as string]: TIER_COLOR[a.tier] } : undefined}>
      <Medal tier={a.tier} locked={!at} />
      <span className="col gap4 grow">
        <span className="trophy-name">{secret ? "???" : a.name}</span>
        <span className="small dim">{secret ? "Keep raging to find out." : a.desc}</span>
        {part != null && part > 0 && a.goal && (
          <span className="trophy-bar" title={`${progress.counts[a.goal.counter].toLocaleString("en-US")} of ${a.goal.n.toLocaleString("en-US")}`}>
            <span style={{ width: `${(part * 100).toFixed(1)}%` }} />
          </span>
        )}
      </span>
      <span className="trophy-side col">
        <span className="trophy-tier" style={{ color: at ? TIER_COLOR[a.tier] : undefined }}>
          {TIER_NAME[a.tier]}
        </span>
        <span className="mono small dim2">{at ? dateOf(at) : `+${TIER_POINTS[a.tier].toLocaleString("en-US")}`}</span>
      </span>
    </li>
  );
}

type Filter = "all" | "got" | "locked";

export function TrophiesDialog({ progress, onClose }: { progress: Progress; onClose: () => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const got = ACHIEVEMENTS.filter((a) => progress.unlocked[a.id]);
  const points = got.reduce((n, a) => n + TIER_POINTS[a.tier], 0);
  const shown = (a: Achievement) => (filter === "all" ? true : filter === "got" ? Boolean(progress.unlocked[a.id]) : !progress.unlocked[a.id]);
  const byGroup = (g: Group) => ACHIEVEMENTS.filter((a) => a.group === g && shown(a));
  return (
    <Modal label="Achievements" width={720} onClose={onClose}>
      <div className="row gap12">
        <h2 className="disp it modal-title grow">Achievements</h2>
        <button type="button" className="close bordered" aria-label="Close achievements" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="trophy-head row gap14">
        <span className="disp it trophy-count">
          {got.length}
          <span className="dim2"> / {ACHIEVEMENTS.length}</span>
        </span>
        <span className="trophy-bar wide">
          <span style={{ width: `${((got.length / ACHIEVEMENTS.length) * 100).toFixed(1)}%` }} />
        </span>
        <span className="mono small dim">+{points.toLocaleString("en-US")} pts</span>
      </div>
      <div role="tablist" className="tabs settings-tabs">
        {(
          [
            ["all", "All"],
            ["got", "Earned"],
            ["locked", "Locked"],
          ] as [Filter, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" type="button" aria-selected={filter === id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="col gap14">
        {GROUPS.map((g) => {
          const list = byGroup(g);
          if (!list.length) return null;
          return (
            <section key={g} className="col gap6">
              <h3 className="settings-sub">{g}</h3>
              <ul className="trophy-list">
                {list.map((a) => (
                  <Card key={a.id} a={a} progress={progress} />
                ))}
              </ul>
            </section>
          );
        })}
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
