import { burnRate, canSlip, elapsed, floorChatter, grade, GRADE_COLOR, shiftStatus, verdict, wasted, wasteReason, type Chatter } from "./crew";
import { bossName } from "../projects/floor";
import { compactNumber, firstLine, shortPaths } from "../../shared/format";
import { department } from "../composer/skills";
import type { Helper, Project, Reply } from "../../shared/types";
import { reportLine } from "./Dock";
import { ForemanAvatar } from "../../shared/ui/Icons";
import { HelperAvatar } from "./Avatars";
import { BotPortrait } from "../bots/BotPortrait";
import type { BotLook } from "../bots/bots";
import { helperTag } from "./names";
import { FireButton } from "./FireButton";

/** How long a task handed out, or a report handed back, shows as a dot on its line. */
const HAND_OUT_MS = 1600;
const REPORT_BACK_MS = 1800;

function secondsAgo(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m`;
}

/** The floor: the foreman at the top, lines down to each helper's desk, and the chatter between. */
export function FloorDrawer({
  project,
  shift,
  rage,
  mood,
  now,
  reporting,
  onClose,
  onOpenHelper,
  onSlip,
  onFire,
  face,
}: {
  project: Project;
  /** The PM bot's face on a bot team. */
  face?: BotLook;
  shift?: Reply;
  rage: string;
  mood: string;
  now: number;
  reporting: boolean;
  onClose: () => void;
  onOpenHelper: (id: string) => void;
  onSlip: (id: string) => void;
  onFire?: (id: string) => void;
}) {
  const crew = shift?.crew ?? [];
  const scrapped = Boolean(shift?.scrapped);
  const tokens = crew.reduce((s, h) => s + h.tokens, 0);
  const lost = crew.reduce((s, h) => s + wasted(h, scrapped), 0);
  const waste = <span className="wasted">{compactNumber(lost)} wasted</span>;

  return (
    <section className="floor drawer" aria-label="The floor">
      <div className="floor-head">
        <span className="disp it">The floor</span>
        <span className="mono dim small">
          {compactNumber(tokens)} tok this shift · {waste}
        </span>
        <span className="grow" />
        <button type="button" className="close filled" aria-label="Close the floor" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="scrolly floor-scroll">
        <div className="foreman-node" style={{ boxShadow: `0 0 0 1.5px ${rage}55, 0 0 30px ${rage}22` }}>
          {face ? <BotPortrait look={face} size={46} /> : <ForemanAvatar size={46} />}
          <div className="col gap2">
            <span className="disp it" style={{ color: rage }} title={bossName(project, true)}>
              {shiftStatus(shift)}
            </span>
            <span className="mono tiny dim2" title={project.foreman ? mood : undefined}>
              avg {compactNumber(crew.length ? tokens / crew.length : 0)} tok per employee · {waste}
            </span>
          </div>
        </div>
        <div className="trunk" />
        {crew.length > 0 ? <div className="bus" /> : <div className="dim centre empty-floor">Nobody on the floor. Give the foreman an order and watch them hire.</div>}
        {shift && shift.done && crew.length === 0 && shift.asked && <div className="alone centre">Asked for {shift.asked}. The foreman did it alone.</div>}
        <div className="tiles">
          {crew.map((h) => (
            <Tile key={h.id} h={h} folder={project.folder} crew={crew} rage={rage} now={now} depts={project.depts} reporting={reporting} scrapped={scrapped} onOpen={() => onOpenHelper(h.id)} onSlip={() => onSlip(h.id)} onFire={onFire} />
          ))}
        </div>
        <Feed lines={shift ? floorChatter(shift) : []} now={now} />
      </div>
    </section>
  );
}

function Feed({ lines, now }: { lines: Chatter[]; now: number }) {
  return (
    <div className="chatter" aria-label="Floor chatter">
      <span className="disp it">Floor chatter</span>
      {lines.length === 0 && <span className="dim small">Quiet. Too quiet.</span>}
      {lines.map((c, i) => (
        <div key={i} className="chat-line msgin" style={{ borderLeftColor: c.color }}>
          <span className="row-between">
            <span className="mono tiny strong" style={{ color: c.color }}>
              {c.who}
            </span>
            <span className="mono tiny faint">{secondsAgo(c.at, now)}</span>
          </span>
          <span className="small">{c.text}</span>
        </div>
      ))}
    </div>
  );
}

type TileProps = { h: Helper; folder: string; crew: Helper[]; rage: string; now: number; depts: boolean; reporting: boolean; scrapped: boolean; onOpen: () => void; onSlip: () => void; onFire?: (id: string) => void };

/** A helper's desk: the card with its grade and numbers, and the verdict under it. */
function Tile({ h, folder, crew, rage, now, depts, reporting, scrapped, onOpen, onSlip, onFire }: TileProps) {
  const g = grade(h, crew);
  const lost = wasted(h, scrapped);
  const top = Math.max(1, ...crew.map((c) => c.tokens));
  return (
    <div className={`tile-wrap clockin${h.status === "slipped" ? " gone" : ""}`}>
      <div className="stub">
        <Packet h={h} now={now} />
      </div>
      <button type="button" className="tile" onClick={onOpen} aria-label={`Employee ${h.badge}: ${h.task}, grade ${g}`}>
        <span className="tile-top">
          <span className="ico18">
            <HelperAvatar badge={h.badge} status={h.status} rage={rage} size={20} look={h.look} />
          </span>
          <span className="dim small">{helperTag(h.badge)}</span>
          {depts && <span className="dept">{department(h.task)}</span>}
          <span className="grow" />
          {g !== "–" && (
            <span className="disp it grade" style={{ color: GRADE_COLOR[g], background: `${GRADE_COLOR[g]}1F` }} title="Graded on tokens against the rest of the crew">
              {g}
            </span>
          )}
        </span>
        <span className="tile-task" style={{ textDecoration: h.status === "slipped" ? "line-through" : undefined }}>
          {h.task}
        </span>
        <span className="mono tile-action ellipsis">{h.status === "working" ? (h.action ? shortPaths(h.action, folder) : "Clocking in…") : h.result !== undefined ? firstLine(h.result) : ""}</span>
        <span className="tile-bar" title="Tokens, against the crew's biggest spender">
          <span style={{ width: `${(h.tokens / top) * 100}%`, background: h.status === "working" ? rage : GRADE_COLOR[g] }} />
        </span>
        <TileNums h={h} now={now} />
        {lost > 0 && (
          <span className="mono tile-waste">
            <span>{compactNumber(lost)} wasted</span>
            <span className="dim">{wasteReason(h, scrapped)}</span>
          </span>
        )}
        {reporting && h.status !== "slipped" && <span className="bubble bubin">{reportLine(h, folder)}</span>}
      </button>
      <span className="tile-verdict">
        <span className="grow strong" style={{ color: GRADE_COLOR[g] }}>
          {verdict(h, g)}
        </span>
        {(g === "F" || g === "D") && canSlip(h) && h.status !== "slipped" && (
          <button type="button" className="fire-now" onClick={onSlip}>
            CLEAR
          </button>
        )}
        {h.firing ? <span className="fire-wait mono">stopping…</span> : <FireButton h={h} onFire={onFire} text />}
      </span>
    </div>
  );
}

/** A dot running down the line as a task is handed out, or up it as the report comes back. */
function Packet({ h, now }: { h: Helper; now: number }) {
  const sent = now - h.startedAt < HAND_OUT_MS;
  const back = h.endedAt !== undefined && now - h.endedAt < REPORT_BACK_MS;
  if (!sent && !back) return null;
  const color = sent ? "#F5C542" : h.outcome === "failed" ? "#FF3D3D" : "#6FD6A8";
  return <span className={sent ? "pktdown" : "pktup"} style={{ background: color, boxShadow: `0 0 8px ${color}` }} />;
}

function TileNums({ h, now }: { h: Helper; now: number }) {
  const rate = burnRate(h, now);
  return (
    <span className="mono tile-nums">
      <span>{compactNumber(h.tokens)} tok</span>
      <span className="burn">{rate > 0 ? `${compactNumber(Math.round(rate))}/s` : h.status === "working" ? "…" : "idle"}</span>
      <span>
        {elapsed(h, now)} · {h.tools} tools
      </span>
    </span>
  );
}
