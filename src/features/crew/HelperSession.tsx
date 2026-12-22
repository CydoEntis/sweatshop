import { useLayoutEffect, useRef } from "react";
import { canSlip, elapsed, STATUS_COLOR, STATUS_WORD, stopLine } from "./crew";
import { compactNumber, plural, relativeTo } from "../../shared/format";
import { department } from "../composer/skills";
import type { Helper, SessionEntry } from "../../shared/types";
import { HelperAvatar } from "./Avatars";
import { Dots } from "../../shared/ui/Dots";
import { Markdown } from "../chat/Markdown";
import { helperTag } from "./names";
import { ICON, Stroke } from "../../shared/ui/Icons";


type Step = Extract<SessionEntry, { kind: "step" }>;

const VERB_COLOR: Record<string, string> = {
  Read: "#F5C542",
  Edit: "#B9A3F5",
  Write: "#D3C9BC",
  Run: "#6FD6A8",
  Search: "#F5C542",
  Fetch: "#7FB0FF",
  Tool: "#B3A899",
};

/** How a finished step went: passed or failed for a command, the lines it changed for an edit. */
function stepMeta(e: Step): string {
  if (!e.done) return "";
  if (e.failed) return "failed";
  if (e.verb === "Run") return "passed";
  if (!e.diff.length) return "";
  const added = e.diff.filter((l) => l.startsWith("+")).length;
  const removed = e.diff.filter((l) => l.startsWith("-")).length;
  return `+${added} −${removed}`;
}

function StepCard({ e, folder, live, rage }: { e: Step; folder: string; live: boolean; rage: string }) {
  const meta = stepMeta(e);
  return (
    <div className="step-card">
      <div className="step-head">
        <span className="mono strong" style={{ color: VERB_COLOR[e.verb] ?? "#B3A899" }}>
          {e.verb}
        </span>
        <span className="mono ellipsis grow">{relativeTo(folder, e.target)}</span>
        {!e.done && live && <Dots color={rage} small />}
        {meta && <span className={`mono tiny${e.failed ? " bad" : meta === "passed" ? " good" : " dim"}`}>{meta}</span>}
      </div>
      {e.diff.length > 0 && (
        <div className="mono step-diff">
          {e.diff.map((l, i) => (
            <div key={i} className={l.startsWith("+") ? "add" : "del"}>
              {l}
            </div>
          ))}
        </div>
      )}
      {e.output && (
        <div className={`mono step-out${e.failed ? " bad" : ""}`}>
          {e.output.split("\n").map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/** One helper's work, read-only: what it said, every tool call, the diffs and the output. */
export function HelperSession({
  helper,
  folder,
  rage,
  now,
  back,
  onClose,
  onSlip,
  onToast,
}: {
  helper: Helper;
  folder: string;
  rage: string;
  now: number;
  /** Where the back button goes: the name of the chat this helper works for. */
  back: string;
  onClose: () => void;
  onSlip: () => void;
  onToast: (text: string) => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [helper.log.length, helper.status]);
  const live = helper.status === "working";
  const color = STATUS_COLOR[helper.status];

  return (
    <div role="region" aria-label="Helper session" className="session">
      <div className="session-head">
        <button type="button" className="session-back" onClick={onClose}>
          <Stroke d={ICON.left} size={14} width={2.5} />
          <span className="ellipsis">Back to {back}</span>
        </button>
        <div className="row gap10 start">
          <span className="ico18 mt3">
            <HelperAvatar badge={helper.badge} status={helper.status} rage={rage} size={22} look={helper.look} />
          </span>
          <div className="col gap2 grow minw0">
            <span className="disp session-task">{helper.task}</span>
            <span className="mono small dim">
              {helperTag(helper.badge)} · {department(helper.task)} · {helper.look ? `on ${helper.boss}'s team` : "hired by the foreman"}
            </span>
          </div>
        </div>
        <div className="row gap10">
          <span className="session-bar">
            <span className={live ? "scan" : ""} style={{ width: "100%", background: color }} />
          </span>
          <span className="mono tiny nowrap" style={{ color }}>
            {STATUS_WORD[helper.status]} · {plural(helper.tools, "tool call")} · {elapsed(helper, now)} · {compactNumber(helper.tokens)} tok
          </span>
        </div>
      </div>
      <div className="scrolly session-body" ref={body}>
        {helper.log.length === 0 && <span className="dim small">{live ? "Clocking in…" : "No work log came back for this helper."}</span>}
        {helper.log.map((e, i) =>
          e.kind === "thought" ? (
            <div key={i} className="thought msgin">
              <Markdown text={e.text} onCopied={onToast} />
            </div>
          ) : (
            <StepCard key={i} e={e} folder={folder} live={live} rage={rage} />
          ),
        )}
        {helper.outcome === "home" && <div className="stopped-note">You said shut up, so this helper stopped here and went home.</div>}
        {helper.outcome === "stopped" && <div className="stopped-note warn">{stopLine(helper)}</div>}
        {helper.result && helper.outcome !== "home" && (
          <div className="result" style={{ borderColor: color }}>
            <span className="strong tiny" style={{ color }}>
              {helper.outcome === "failed" ? "Told the foreman it failed" : "Report sent to the foreman"}
            </span>
            <Markdown text={helper.result} onCopied={onToast} />
          </div>
        )}
      </div>
      <div className="session-foot">
        <span className="grow">Read-only. To change what it does, tell the foreman.</span>
        {canSlip(helper) && (
          <button type="button" className="slip-outline" onClick={onSlip}>
            Pink-slip
          </button>
        )}
      </div>
    </div>
  );
}
