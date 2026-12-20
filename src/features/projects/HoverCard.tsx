import { useEffect, useRef, useState, type ReactNode } from "react";
import { compactNumber, homePath } from "../../shared/format";
import type { Project } from "../../shared/types";
import { PROVIDERS } from "../../shared/ui/Icons";
import { projectTokens } from "../crew/crew";
import { EFFORTS, modelName } from "../models/models";
import { levelForHeat } from "../rage/heat";
import { LEVELS } from "../rage/rage";
import { branchOf, crewColor, crewCount, crewWord, hoverStatus, hoverWhen, inWorktree, liveCrew, projectFolder, ROWS_SHOWN } from "./cards";
import { lastOrder, lastReply, sessionTitle, sideBucket } from "./floor";

/** The hover card waits this long, and much less when it's already up and the pointer moves to the next card. */
const HOVER_DELAY_MS = 380;
const HOVER_MOVE_MS = 60;
/** The hover card's rough height, so it never runs off the bottom of the window. */
const HOVER_HEIGHT = 340;
const HOVER_TOP_MIN = 56;
const HOVER_GAP = 8;

export type Access = { name: string; danger: boolean };
type Hover = { id: string; top: number; left: number };

/** Which card the pointer rests on, and where its hover card goes: beside the sidebar, level with the card. */
export function useHoverCard() {
  const [hover, setHover] = useState<Hover>();
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = (id: string, el: HTMLElement) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => {
        if (!el.isConnected) return;
        const r = el.getBoundingClientRect();
        const side = el.closest(".side")?.getBoundingClientRect();
        setHover({ id, top: Math.max(HOVER_TOP_MIN, Math.min(r.top - 4, window.innerHeight - HOVER_HEIGHT)), left: (side?.right ?? r.right) + HOVER_GAP });
      },
      hover ? HOVER_MOVE_MS : HOVER_DELAY_MS,
    );
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setHover(undefined);
  };
  return { hover, show, hide };
}

function foremanLine(p: Project): string {
  const effort = EFFORTS.find((e) => e.id === p.effort)?.name ?? "default reasoning";
  return [p.bot || p.team ? p.foreman?.badge : undefined, PROVIDERS[p.provider].label, modelName(p), effort].filter(Boolean).join(" · ");
}

function ordersLine(p: Project): string {
  const orders = p.messages.filter((m) => m.kind === "order").length;
  if (!orders) return "none yet";
  const last = lastOrder(p)?.words.trim().split("\n")[0];
  return `${orders}${last ? ` · last “${last}”` : ""}`;
}

function folderLine(p: Project): string {
  if (p.noProject) return "—";
  if (!p.root) return "not picked yet";
  return p.machine ? p.root : homePath(p.root);
}

/** Everything about a project at a glance, while the pointer rests on its card. */
export function HoverCard({ project: p, heat, now, access, top, left }: { project: Project; heat: number; now: number; access: Access; top: number; left: number }) {
  const rage = LEVELS[levelForHeat(heat)].color;
  const bucket = sideBucket(p);
  const crew = liveCrew(p);
  const status = hoverStatus(p, bucket, crewCount(crew), rage);
  const branch = branchOf(p);
  const rows: { key: string; value: ReactNode; mono?: boolean }[] = [
    { key: "Project", value: projectFolder(p) },
    { key: "Folder", value: folderLine(p), mono: true },
    { key: "Branch", value: branch ? `${branch} · ${inWorktree(p) ? "worktree" : "checkout"}` : "—", mono: true },
    { key: "Machine", value: p.machine ? `${p.machine.name} (${p.machine.host})` : "This PC" },
    { key: "Foreman", value: <span style={{ color: PROVIDERS[p.provider].color }}>{foremanLine(p)}</span> },
    { key: "Access", value: <span className={access.danger ? "err" : ""}>{access.name}</span> },
    { key: "Orders", value: ordersLine(p) },
    { key: "Tokens", value: compactNumber(projectTokens(p).total), mono: true },
  ];
  return (
    <div className="hover-card pop" role="tooltip" style={{ top, left }}>
      <div className="hc-head">
        <div className="hc-line">
          <span className="hc-dot" style={{ background: status.color, boxShadow: `0 0 6px ${status.color}` }} />
          <span className="hc-status" style={{ color: status.color }}>
            {status.text}
          </span>
          <span className="grow" />
          <span className="mono hc-when">{hoverWhen(bucket, lastReply(p), now)}</span>
        </div>
        <div className="hc-title">{sessionTitle(p)}</div>
      </div>
      <div className="hc-rows">
        {rows.map((r) => (
          <div key={r.key} className="hc-row">
            <span className="hc-key">{r.key}</span>
            <span className={r.mono ? "mono" : ""}>{r.value}</span>
          </div>
        ))}
      </div>
      {crew.length > 0 && (
        <div className="hc-crew">
          <span className="hc-crew-head">Helpers · {crew.length}</span>
          {crew.slice(0, ROWS_SHOWN).map((h) => (
            <div key={h.id} className="hc-helper">
              <span className="hc-dot small" style={{ background: crewColor(h, rage) }} />
              <span className="ellipsis grow">{h.task}</span>
              <span className="mono" style={{ color: crewColor(h, rage) }}>
                {crewWord(h, now)}
              </span>
            </div>
          ))}
          {crew.length > ROWS_SHOWN && <span className="hc-when">+{crew.length - ROWS_SHOWN} more</span>}
        </div>
      )}
    </div>
  );
}
