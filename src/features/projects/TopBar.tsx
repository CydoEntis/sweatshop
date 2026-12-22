import type { ReactNode, RefObject } from "react";
import { sessionTitle, sideBucket } from "./floor";
import { compactNumber, withCommas } from "../../shared/format";
import { isMac, showCombo } from "../../shared/keys";
import { LEVELS } from "../rage/rage";
import { multiplier, rankFor, STREAK_WINDOW_MS } from "../rage/score";
import { useCountUp } from "../rage/useCountUp";
import type { Project, RageLevel } from "../../shared/types";
import { MARK, WORDMARK } from "../../shared/ui/Brand";
import { AgentLogo, ICON, PROVIDERS, Stroke } from "../../shared/ui/Icons";
import { WindowControls } from "../../shared/ui/WindowControls";
import { SandboxBadge } from "../sandbox/SandboxBadge";
import type { Guarded } from "../sandbox/sandbox";

/** The window's title bar: the brand, the way into the command palette, and the window's own buttons. Drag it to move the window. */
export function TitleBar({
  level,
  palette,
  update,
}: {
  level: RageLevel;
  palette: { keys: string; onOpen: () => void };
  /** A newer version is out: the pill that says so, and opens Settings → Updates. */
  update?: { version: string; onOpen: () => void };
}) {
  return (
    // Drag it to move the window, double-click to maximise.
    <header
      className={`top${isMac ? " mac" : ""}`}
      data-tauri-drag-region="deep"
    >
      <div className="brand">
        {/* The same factory as the app icon; it glows and shakes as the floor heats up. */}
        <img
          className={`brand-face lv${level}`}
          src={MARK}
          alt=""
          title={`The floor is ${LEVELS[level].name.toLowerCase()}`}
          draggable={false}
        />
        <img
          className="logo-word"
          src={WORDMARK}
          alt="Sweatshop"
          draggable={false}
        />
      </div>
      <span className="grow" />
      <button
        type="button"
        className="palette-open"
        title="Jump to a project or bot, or run an action"
        onClick={palette.onOpen}
      >
        <Stroke d={ICON.search} size={13} width={2.2} />
        <span className="grow">Search or run a command</span>
        <kbd>{showCombo(palette.keys)}</kbd>
      </button>
      {update && (
        <button type="button" className="update-pill" title={`Sweatshop ${update.version} is out. Click to install it.`} onClick={update.onOpen}>
          <Stroke d={ICON.up} size={13} width={2.6} />
          Update to {update.version}
        </button>
      )}
      <WindowControls />
    </header>
  );
}

/**
 * Your score, across every project and bot: the rank it has earned, how many achievements are
 * unlocked, and the streak while one is going. It sits at the foot of the sidebar; points fly here.
 */
export function ScoreCard(props: {
  accent: string;
  score: number;
  shown: number;
  bump: number;
  /** No counting up: the new score just appears. */
  still: boolean;
  streak: number;
  streakSince: number;
  now: number;
  scoreRef: RefObject<HTMLSpanElement | null>;
  trophies: { got: number; total: number };
  onOpen: () => void;
  /** The points just earned, popping up over the card. */
  pops?: ReactNode;
}) {
  const rank = rankFor(props.score);
  const counted = useCountUp(props.shown, props.still);
  const left =
    props.streak > 0 && props.streakSince
      ? Math.max(0, STREAK_WINDOW_MS - (props.now - props.streakSince)) / 1000
      : 0;
  const live = props.streak >= 2 && left > 0;
  const tip = `Your score from every project and bot. ${rank.name} is rank ${rank.level}${rank.next ? `; the next rank comes at ${withCommas(rank.next)}` : ""}. ${props.trophies.got} of ${props.trophies.total} achievements unlocked.`;
  return (
    <div className="score-slot">
      {props.pops}
      <button
        type="button"
        className="score-card"
        title={tip}
        aria-label={`${tip} Open achievements.`}
        onClick={props.onOpen}
      >
        <RankHex level={rank.level} />
        <span className="col gap4 grow minw0">
          <span className="row gap8">
            <span className="disp it rank-name ellipsis grow">{rank.name}</span>
            <span
              ref={props.scoreRef}
              className={`score-wrap${props.bump ? (props.bump % 2 ? " ba" : " bb") : ""}`}
            >
              <span className="disp it score">{withCommas(counted)}</span>
            </span>
          </span>
          <span className="row gap8">
            <span className="xp grow">
              <span style={{ width: `${(rank.progress * 100).toFixed(1)}%` }} />
            </span>
            {live ? (
              // While replies keep coming in quick succession every point is multiplied; the seconds are what's left.
              <span
                className={`streak-pill${props.streak % 2 ? " ma" : " mb"}`}
                style={{
                  color: props.accent,
                  boxShadow: `0 0 ${6 + props.streak * 2}px ${props.accent}66`,
                }}
              >
                ×{multiplier(props.streak)} · {Math.ceil(left)}s
              </span>
            ) : (
              <span className="rank-trophies mono">
                <Stroke d={ICON.award} size={12} width={2.2} />
                {props.trophies.got}/{props.trophies.total}
              </span>
            )}
          </span>
        </span>
      </button>
    </div>
  );
}

function RankHex({ level }: { level: number }) {
  return (
    <svg
      className="rank-hex"
      width="28"
      height="30"
      viewBox="0 0 30 32"
      aria-hidden
    >
      <path
        d="M15 1l13 7v16l-13 7L2 24V8z"
        fill="#F2C94C22"
        stroke="#F2C94C"
        strokeWidth="2"
      />
      <text
        x="15"
        y="21"
        textAnchor="middle"
        fontFamily="Inter Variable, Inter, sans-serif"
        fontWeight="900"
        fontSize="13"
        fill="#F2C94C"
      >
        {level}
      </text>
    </svg>
  );
}

/** The head of the pane: which project or bot this chat is, what runs it, and what it has cost. */
export function PaneHead(props: {
  project: Project;
  accent: string;
  mood: string;
  moodShort: string;
  chill: boolean;
  tokens: number;
  wasted: number;
  guard: Guarded;
  onTokens: () => void;
  pulls?: { open: number; failing: boolean };
  onPulls?: () => void;
}) {
  const { project, accent } = props;
  const bucket = sideBucket(project);
  return (
    <div className="pane-head">
      <div className="where">
        <span
          className="row gap8 minw0"
          title={`Running on ${PROVIDERS[project.provider].label}`}
        >
          <AgentLogo provider={project.provider} size={16} />
          <span className="disp it name ellipsis">{sessionTitle(project)}</span>
        </span>
        <span className="sub">
          <span className="ellipsis">
            {/* The folder and branch sit under the message box; up here it's what the project is doing, then how the foreman feels about it. */}
            {project.bot
              ? "Bot"
              : project.team
                ? `${project.foreman?.badge ?? "PM"} · PM`
                : PROVIDERS[project.provider].label}
            {bucket !== "idle" && (
              <>
                {" · "}
                <span className={`state${bucket === "working" ? "" : " needs"}`}>{bucket === "working" ? "working" : "needs you"}</span>
              </>
            )}
            {project.foreman && (
              <>
                {" · "}
                <span
                  className={`mood${props.chill ? " chill" : ""}`}
                  style={props.chill ? undefined : { color: accent }}
                  title={props.mood}
                >
                  {props.chill && (
                    <Stroke d={ICON.snow} size={11} width={2.2} />
                  )}
                  {props.moodShort}
                </span>
              </>
            )}
          </span>
        </span>
      </div>
      <span className="grow" />
      <SandboxBadge guard={props.guard} />
      {props.pulls && props.pulls.open > 0 && props.onPulls && (
        <button
          type="button"
          className={`pane-prs${props.pulls.failing ? " bad" : ""}`}
          title={
            props.pulls.failing
              ? "Open pull requests, some failing their checks"
              : "Open pull requests"
          }
          onClick={props.onPulls}
        >
          <Stroke d={ICON.pull} size={13} width={2.2} />
          PRs
          <span className="pane-prs-n">{props.pulls.open}</span>
        </button>
      )}
      <button
        type="button"
        className="tok"
        title="Token breakdown"
        onClick={props.onTokens}
      >
        <span className="mono strong">
          {compactNumber(props.tokens)} <span className="dim normal">tok</span>
        </span>
        <span className="mono wasted">
          {compactNumber(props.wasted)} wasted
        </span>
      </button>
    </div>
  );
}
