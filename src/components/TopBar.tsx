import { useState, type RefObject } from "react";
import { compactNumber, withCommas } from "../lib/format";
import { rankFor, STREAK_WINDOW_MS } from "../lib/score";
import { LEVELS } from "../lib/rage";
import type { Project, RageLevel } from "../lib/types";
import { BRAND_FACES } from "./Brand";
import { ICON, PROVIDERS, Stroke } from "./Icons";

export function TopBar(props: {
  project?: Project;
  level: RageLevel;
  accent: string;
  headBg: string;
  mood: string;
  moodShort: string;
  tokens: number;
  wasted: number;
  score: number;
  shown: number;
  bump: number;
  streak: number;
  streakSince: number;
  now: number;
  sound: boolean;
  canFire: boolean;
  scoreRef: RefObject<HTMLDivElement | null>;
  onTokens: () => void;
  onSound: () => void;
  onHow: () => void;
  onSettings: () => void;
  onFire: () => void;
}) {
  const { project, accent } = props;
  const [menu, setMenu] = useState(false);
  const rank = rankFor(props.score);
  const left = props.streak > 0 && props.streakSince ? Math.max(0, STREAK_WINDOW_MS - (props.now - props.streakSince)) / 1000 : 0;
  const live = props.streak >= 2 && left > 0;
  const branch =
    project && !project.noProject && project.isRepo
      ? project.branch.mode === "stay"
        ? project.currentBranch
        : project.branch.branch
      : undefined;

  return (
    <header className="top" style={{ background: props.headBg }}>
      <div className="brand">
        {/* The mascot gets angrier with the floor: one face per rage level. */}
        <img className={`brand-face lv${props.level}`} src={BRAND_FACES[props.level]} alt="" title={`The floor is ${LEVELS[props.level].name.toLowerCase()}`} draggable={false} />
        <span className="disp it logo-word">SWEATSHOP</span>
      </div>
      {project && (
        <>
          <div className="where">
            <span className="disp it name ellipsis">{project.name}</span>
            <span className="sub">
              <span className="ellipsis">
                {project.foreman ? `Foreman ${project.foreman.badge}` : "No foreman"} · {PROVIDERS[project.provider].label}
                {branch && (
                  <>
                    {" · "}
                    <span className="mono branch">⑂ {branch}</span>
                  </>
                )}
                {project.branch.worktree && !project.fresh && <span className="wt">worktree</span>}
                {project.foreman && (
                  <>
                    {" · "}
                    <span className="mood" style={{ color: accent }} title={props.mood}>
                      {props.moodShort}
                    </span>
                  </>
                )}
              </span>
              {!project.fresh && (
                <button type="button" className="fire-chip" disabled={!props.canFire} onClick={props.onFire}>
                  Fire
                </button>
              )}
            </span>
          </div>
        </>
      )}
      <span className="grow" />
      {project && (
        <>
          <button type="button" className="tok" title="Token breakdown" onClick={props.onTokens}>
            <span className="mono strong">
              {compactNumber(props.tokens)} <span className="dim normal">tok</span>
            </span>
            <span className="mono wasted">{compactNumber(props.wasted)} wasted</span>
          </button>
          <span className="vr" />
        </>
      )}
      <div className="rank" title={`${rank.name}${rank.next ? ` · next rank at ${withCommas(rank.next)}` : ""}`}>
        <svg width="30" height="32" viewBox="0 0 30 32" aria-hidden>
          <path d="M15 1l13 7v16l-13 7L2 24V8z" fill="#F2C94C22" stroke="#F2C94C" strokeWidth="2" />
          <text x="15" y="21" textAnchor="middle" fontFamily="Inter Variable, Inter, sans-serif" fontWeight="900" fontSize="13" fill="#F2C94C">
            {rank.level}
          </text>
        </svg>
        <span className="col gap4">
          <span className="disp it rank-name">{rank.name}</span>
          <span className="xp">
            <span style={{ width: `${(rank.progress * 100).toFixed(1)}%` }} />
          </span>
        </span>
      </div>
      <div ref={props.scoreRef} className={`score-wrap${props.bump ? (props.bump % 2 ? " ba" : " bb") : ""}`}>
        <span className="disp it score">{withCommas(props.shown)}</span>
        <div className="streak">
          <span
            className={`mult${live ? (props.streak % 2 ? " ma" : " mb") : ""}`}
            style={{
              color: live ? accent : "#463D33",
              fontSize: props.streak >= 4 && live ? 36 : live ? 32 : 26,
              textShadow: live ? `0 3px 0 #0A0908, 0 0 ${10 + props.streak * 5}px ${accent}` : "none",
            }}
          >
            ×{live ? Math.min(8, props.streak) : 1}
          </span>
          <span className="streak-bar">
            <span style={{ width: `${live ? (left / 20) * 100 : 0}%`, background: live ? accent : "#857B6F" }} />
          </span>
          <span className="streak-word" style={{ color: live ? accent : "#857B6F" }}>
            {live ? `STREAK ${Math.ceil(left)}s` : "no streak"}
          </span>
        </div>
      </div>
      <span className="vr" />
      <button type="button" className="icon-btn ghost" aria-pressed={props.sound} aria-label={props.sound ? "Sound on" : "Sound off"} title={props.sound ? "Sound on" : "Sound off"} onClick={props.onSound}>
        <Stroke d={props.sound ? ICON.soundOn : ICON.soundOff} size={17} />
      </button>
      <div className="rel">
        <button type="button" className="icon-btn ghost more" aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          ⋯
        </button>
        {menu && (
          <div role="menu" className="pop-menu down" onMouseLeave={() => setMenu(false)}>
            <button role="menuitem" type="button" className="menu-item" onClick={() => (setMenu(false), props.onHow())}>
              How it works
            </button>
            <button role="menuitem" type="button" className="menu-item" onClick={() => (setMenu(false), props.onSettings())}>
              Settings
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
