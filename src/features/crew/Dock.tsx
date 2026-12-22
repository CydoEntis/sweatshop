import { useState } from "react";
import { burnRate, canSlip, needsLook, stopLine, pickUpWords, dockPace, crewSummary, elapsed, statusClass, statusWord } from "./crew";
import { compactNumber, firstLine, shortPaths } from "../../shared/format";
import type { Helper, Reply } from "../../shared/types";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { HelperFace, TaskTags } from "./HelperBits";
import { FireButton } from "./FireButton";

const SPARK_SAMPLES = 40;
const SPARK_W = 80;
const SPARK_H = 18;
const REPORT_CHARS = 120;
const LIST_HEIGHT = 176;

function sparkPath(history: number[]): string {
  const peak = Math.max(1, ...history);
  return history
    .slice(-SPARK_SAMPLES)
    .map((b, i) => `${i === 0 ? "M" : "L"}${(i * SPARK_W) / (SPARK_SAMPLES - 1)},${SPARK_H - (b / peak) * 16}`)
    .join(" ");
}

/** What a helper answers when the boss asks for a report: what they're on, or how it went. */
export function reportLine(h: Helper, folder: string): string {
  if (h.status === "working") return h.action ? `On it: ${shortPaths(h.action, folder)}` : "Just clocked in.";
  if (h.status === "stopped") return stopLine(h).slice(0, REPORT_CHARS);
  if (h.result) return firstLine(h.result).slice(0, REPORT_CHARS);
  return statusWord(h);
}

function HelperRow({
  h,
  folder,
  rage,
  now,
  depts,
  reporting,
  onOpen,
  onPickUp,
  onFire,
  burn = true,
}: {
  h: Helper;
  folder: string;
  rage: string;
  now: number;
  depts: boolean;
  reporting: boolean;
  onOpen: (id: string) => void;
  onPickUp?: (text: string) => void;
  onFire?: (id: string) => void;
  burn?: boolean;
}) {
  const rate = burnRate(h, now);
  const right = h.firing ? "stopping…" : h.status === "working" ? elapsed(h, now) : statusWord(h);
  return (
    <div className="hrow-wrap">
      <button
        type="button"
        className={`hrow${burn ? " with-burn" : ""} st-${statusClass(h)}`}
        onClick={() => onOpen(h.id)}
        aria-label={`Employee ${h.badge}: ${h.task}, ${statusWord(h)}`}
        title={h.status === "stopped" ? stopLine(h) : (h.result ?? h.task)}
      >
        <HelperFace h={h} rage={rage} />
        <span className="task">
          {h.task}
          <TaskTags h={h} depts={depts} />
        </span>
        <span className="mono action">{h.action ? shortPaths(h.action, folder) : ""}</span>
        <span className={`mono when st-${statusClass(h)}`}>{right}</span>
        {burn && <span className="mono burn">{rate > 0 ? `${compactNumber(Math.round(rate))}/s` : ""}</span>}
      </button>
      <FireButton h={h} onFire={onFire} />
      {needsLook(h) && (
        <span className="hrow-trouble">
          <span className="small">{h.status === "stopped" ? stopLine(h) : `Failed${h.result ? `: ${firstLine(h.result)}` : ""}`}</span>
          {onPickUp && (
            <button type="button" className="slip-outline" onClick={() => onPickUp(pickUpWords(h))}>
              Ask the foreman
            </button>
          )}
        </span>
      )}
      {reporting && h.status !== "slipped" && <span className="bubble bubin">{reportLine(h, folder)}</span>}
    </div>
  );
}

/** The helpers bar on top of the message box: who's working, what they're on, and the burn. */
export function Dock({
  shift,
  folder,
  rage,
  now,
  depts,
  reporting,
  warned,
  burnHistory,
  onOpen,
  onPickUp,
  onFire,
  onSlipFinished,
}: {
  shift: Reply;
  folder: string;
  rage: string;
  now: number;
  depts: boolean;
  reporting: boolean;
  warned: boolean;
  burnHistory: number[];
  onOpen: (id: string) => void;
  onPickUp?: (text: string) => void;
  onFire?: (id: string) => void;
  onSlipFinished: () => void;
}) {
  // Open while the crew works; once the shift is over it folds to one line unless the boss opens it.
  const [choice, setChoice] = useState<boolean>();
  // A helper that ended badly keeps the bar open until the boss has seen it.
  const open = choice ?? (!shift.done || shift.crew.some(needsLook));
  const crew = shift.crew.filter((h) => h.status !== "slipped");
  const finished = crew.filter(canSlip).length;
  const doneShare = crew.length ? crew.filter((h) => h.status !== "working").length / crew.length : 0;

  return (
    <div className="dock" role="region" aria-label="Employees">
      <button type="button" className="dock-head" onClick={() => setChoice(!open)} aria-expanded={open}>
        <span className="disp it dock-title">{crew.some((h) => h.look) ? "Team" : "Employees"}</span>
        <span className="dim ellipsis" title="The foreman's crew">
          {crewSummary(crew)}
        </span>
        {warned && <span className="tag warn">LAST WARNING</span>}
        <span className="grow" />
        <svg width="80" height="20" viewBox="0 0 80 20" aria-hidden>
          <path d={sparkPath(burnHistory)} fill="none" stroke="#FF9F1C" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        <span className="mono burn-now" title="Tokens a second, from what the agents report">
          {dockPace(crew, now)}
        </span>
        <span className={`chev${open ? " open" : ""}`}>
          <Stroke d={ICON.up} size={12} width={2.5} />
        </span>
      </button>
      <div className="dock-bar">
        <span style={{ width: `${doneShare * 100}%`, background: `linear-gradient(90deg, #F5C542, ${rage})`, boxShadow: `0 0 8px ${rage}` }} />
      </div>
      <div className="dock-list" style={{ maxHeight: open ? LIST_HEIGHT : 0 }}>
        <div className="scrolly dock-scroll">
          {crew.map((h) => (
            <HelperRow key={h.id} h={h} folder={folder} rage={rage} now={now} depts={depts} reporting={reporting} onOpen={onOpen} onPickUp={onPickUp} onFire={onFire} />
          ))}
        </div>
        {finished > 0 && (
          <div className="dock-foot">
            <button type="button" className="slip-btn" onClick={onSlipFinished}>
              Clear finished ({finished})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
