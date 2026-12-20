import { useState, type RefObject } from "react";
import { sessionTitle } from "../lib/floor";
import { compactNumber, withCommas } from "../lib/format";
import { rankFor, STREAK_WINDOW_MS } from "../lib/score";
import { LEVELS } from "../lib/rage";
import type { Project, RageLevel } from "../lib/types";
import { MARK } from "./Brand";
import { AgentLogo, ICON, PROVIDERS, Stroke } from "./Icons";
import { WindowControls } from "./WindowControls";
import { isMac } from "../lib/keys";

/** The window's title bar: the brand, rank, score and window buttons; nothing about one project. */
export function TitleBar(props: {
  level: RageLevel;
  accent: string;
  headBg: string;
  score: number;
  shown: number;
  bump: number;
  streak: number;
  streakSince: number;
  now: number;
  sound: boolean;
  scoreRef: RefObject<HTMLDivElement | null>;
  onSound: () => void;
  onSettings: () => void;
  trophies: { got: number; total: number };
  onTrophies: () => void;
}) {
  const { accent } = props;
  const [menu, setMenu] = useState(false);
  const rank = rankFor(props.score);
  const left = props.streak > 0 && props.streakSince ? Math.max(0, STREAK_WINDOW_MS - (props.now - props.streakSince)) / 1000 : 0;
  const live = props.streak >= 2 && left > 0;

  return (
    // Drag it to move the window, double-click to maximise.
    <header className={`top${isMac ? " mac" : ""}`} style={{ background: props.headBg }} data-tauri-drag-region="deep">
      <div className="brand">
        {/* The same factory as the app icon; it glows and shakes as the floor heats up. */}
        <img className={`brand-face lv${props.level}`} src={MARK} alt="" title={`The floor is ${LEVELS[props.level].name.toLowerCase()}`} draggable={false} />
        <span className="disp it logo-word">SWEATSHOP</span>
      </div>
      <span className="grow" />
      <button
        type="button"
        className="rank"
        title={`${rank.name}${rank.next ? ` · next rank at ${withCommas(rank.next)}` : ""} · Achievements ${props.trophies.got}/${props.trophies.total}`}
        onClick={props.onTrophies}
      >
        <svg width="22" height="24" viewBox="0 0 30 32" aria-hidden>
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
        <span className="rank-trophies mono" aria-label={`${props.trophies.got} of ${props.trophies.total} achievements`}>
          <svg width="12" height="12" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M9 4h14v6a7 7 0 0 1-14 0zM16 17v5M11 27h10l-1.5-5h-7z" fill="currentColor" />
          </svg>
          {props.trophies.got}
        </span>
      </button>
      <div ref={props.scoreRef} className={`score-wrap${props.bump ? (props.bump % 2 ? " ba" : " bb") : ""}`}>
        <span className="disp it score">{withCommas(props.shown)}</span>
        <div className="streak">
          <span
            className={`mult${live ? (props.streak % 2 ? " ma" : " mb") : ""}`}
            style={{
              color: live ? accent : "#463D33",
              fontSize: props.streak >= 4 && live ? 21 : live ? 19 : 16,
              textShadow: live ? `0 2px 0 #0A0908, 0 0 ${8 + props.streak * 3}px ${accent}` : "none",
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
            <button role="menuitem" type="button" className="menu-item" onClick={() => (setMenu(false), props.onSettings())}>
              Settings
            </button>
          </div>
        )}
      </div>
      <WindowControls />
    </header>
  );
}

/** The head of the pane: which project or bot this chat is, who runs it, and what it has cost. */
export function PaneHead(props: { project: Project; accent: string; mood: string; moodShort: string; tokens: number; wasted: number; canFire: boolean; onTokens: () => void; onFire: () => void }) {
  const { project, accent } = props;
  return (
    <div className="pane-head">
      <div className="where">
        <span className="row gap8 minw0" title={`Running on ${PROVIDERS[project.provider].label}`}>
          <AgentLogo provider={project.provider} size={16} />
          <span className="disp it name ellipsis">{sessionTitle(project)}</span>
        </span>
        <span className="sub">
          <span className="ellipsis">
            {/* The agent, folder and branch sit under the message box; up here it's who and how they feel. */}
            {project.foreman ? (project.bot ? "Bot" : project.team ? `${project.foreman.badge} · PM` : `Foreman ${project.foreman.badge}`) : "No foreman"}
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
      <span className="grow" />
      <button type="button" className="tok" title="Token breakdown" onClick={props.onTokens}>
        <span className="mono strong">
          {compactNumber(props.tokens)} <span className="dim normal">tok</span>
        </span>
        <span className="mono wasted">{compactNumber(props.wasted)} wasted</span>
      </button>
    </div>
  );
}
