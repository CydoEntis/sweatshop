import { useState } from "react";
import { burnRate, canSlip, elapsed, STATUS_WORD } from "../lib/crew";
import { compactNumber, shortPaths } from "../lib/format";
import { department } from "../lib/skills";
import type { Helper, Reply } from "../lib/types";
import { HelperAvatar, ICON, Stroke } from "./Icons";
import { helperTag } from "../lib/names";

const SPARK_SAMPLES = 40;

/** What a helper answers when the boss asks for a report: what they're on, or how it went. */
export function reportLine(h: Helper, folder: string): string {
  if (h.status === "working") return h.action ? `On it: ${shortPaths(h.action, folder)}` : "Just clocked in.";
  if (h.result) return h.result.split("\n")[0]?.slice(0, 120) ?? "";
  return STATUS_WORD[h.status];
}

export function HelperRow({
  h,
  folder,
  rage,
  now,
  depts,
  reporting,
  onOpen,
  burn = true,
}: {
  h: Helper;
  folder: string;
  rage: string;
  now: number;
  depts: boolean;
  reporting: boolean;
  onOpen: (id: string) => void;
  burn?: boolean;
}) {
  const rate = burnRate(h, now);
  const right = h.status === "working" ? elapsed(h, now) : STATUS_WORD[h.status];
  return (
    <div className="hrow-wrap">
      <button
        type="button"
        className={`hrow${burn ? " with-burn" : ""} st-${h.status}`}
        onClick={() => onOpen(h.id)}
        aria-label={`Helper ${h.badge}: ${h.task}, ${STATUS_WORD[h.status]}`}
        title={h.result ?? h.task}
      >
        <span className="ico">
          <HelperAvatar badge={h.badge} status={h.status} rage={rage} look={h.look} />
        </span>
        <span className="dim ellipsis">{helperTag(h.badge)}</span>
        <span className="task">
          {h.task}
          {depts && <span className="dept">{department(h.task)}</span>}
          {h.status === "promoted" && <span className="crown">Employee of the month</span>}
        </span>
        <span className="mono action">{h.action ? shortPaths(h.action, folder) : ""}</span>
        <span className={`mono when st-${h.status}`}>{right}</span>
        {burn && <span className="mono burn">{rate > 0 ? `${compactNumber(Math.round(rate))}/s` : ""}</span>}
      </button>
      {reporting && h.status !== "slipped" && <span className="bubble bubin">{reportLine(h, folder)}</span>}
    </div>
  );
}

/** The helpers bar on top of the message box: who's working, what they're on, and the burn. */
export function Dock({
  shift,
  folder,
  foreman,
  rage,
  now,
  depts,
  reporting,
  warned,
  burnHistory,
  onOpen,
  onSlipFinished,
}: {
  shift: Reply;
  folder: string;
  foreman: string;
  rage: string;
  now: number;
  depts: boolean;
  reporting: boolean;
  warned: boolean;
  burnHistory: number[];
  onOpen: (id: string) => void;
  onSlipFinished: () => void;
}) {
  // Open while the crew works; once the shift is over it folds to one line unless the boss opens it.
  const [choice, setChoice] = useState<boolean>();
  const open = choice ?? !shift.done;
  const setOpen = (next: boolean) => setChoice(next);
  const crew = shift.crew.filter((h) => h.status !== "slipped");
  const count = (s: Helper["status"]) => crew.filter((h) => h.status === s).length;
  const summary = [
    count("working") && `${count("working")} working`,
    count("done") + count("promoted") && `${count("done") + count("promoted")} done`,
    count("failed") && `${count("failed")} failed`,
    count("home") && `${count("home")} sent home`,
  ]
    .filter(Boolean)
    .join(" · ");
  const burn = crew.reduce((sum, h) => sum + burnRate(h, now), 0);
  const finished = crew.filter(canSlip).length;
  const doneShare = crew.length ? crew.filter((h) => h.status !== "working").length / crew.length : 0;
  const peak = Math.max(1, ...burnHistory);
  const spark = burnHistory
    .slice(-SPARK_SAMPLES)
    .map((b, i) => `${i === 0 ? "M" : "L"}${(i * 80) / (SPARK_SAMPLES - 1)},${18 - (b / peak) * 16}`)
    .join(" ");

  return (
    <div className="dock" role="region" aria-label="Helpers">
      <button type="button" className="dock-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="disp it dock-title">{crew.some((h) => h.look) ? "Team" : "Helpers"}</span>
        <span className="dim ellipsis" title={`Foreman ${foreman}'s crew`}>
          {summary}
        </span>
        {warned && <span className="tag warn">LAST WARNING</span>}
        <span className="grow" />
        <svg width="80" height="20" viewBox="0 0 80 20" aria-hidden>
          <path d={spark} fill="none" stroke="#FF9F1C" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        <span className="mono burn-now" title="Tokens a second, from what the agents report">
          {burn > 0 ? `${compactNumber(Math.round(burn))} tok/s` : "idle"}
        </span>
        <span className={`chev${open ? " open" : ""}`}>
          <Stroke d={ICON.up} size={12} width={2.5} />
        </span>
      </button>
      <div className="dock-bar">
        <span style={{ width: `${doneShare * 100}%`, background: `linear-gradient(90deg, #F5C542, ${rage})`, boxShadow: `0 0 8px ${rage}` }} />
      </div>
      <div className="dock-list" style={{ maxHeight: open ? 176 : 0 }}>
        <div className="scrolly dock-scroll">
          {crew.map((h) => (
            <HelperRow key={h.id} h={h} folder={folder} rage={rage} now={now} depts={depts} reporting={reporting} onOpen={onOpen} />
          ))}
        </div>
        {finished > 0 && (
          <div className="dock-foot">
            <button type="button" className="slip-btn" onClick={onSlipFinished}>
              Pink-slip finished ({finished})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
