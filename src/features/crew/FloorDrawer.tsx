import { burnRate, canSlip, elapsed, grade, GRADE_COLOR, verdict, wasted, wasteReason } from "./crew";
import { bossName } from "../projects/floor";
import { compactNumber, shortPaths } from "../../shared/format";
import { department } from "../composer/skills";
import type { Helper, Project, Reply } from "../../shared/types";
import { reportLine } from "./Dock";
import { ForemanAvatar, HelperAvatar } from "../../shared/ui/Icons";
import { BotPortrait } from "../bots/BotPortrait";
import type { BotLook } from "../bots/bots";
import { helperTag, bossTag } from "./names";

/** How long a task handed out, or a report handed back, shows as a dot on its line. */
const HAND_OUT_MS = 1600;
const REPORT_BACK_MS = 1800;
const FEED_KEPT = 30;

type Chatter = { at: number; who: string; text: string; color: string };

function chatter(shift: Reply, foreman: string): Chatter[] {
  const lines: Chatter[] = [];
  for (const h of shift.crew) {
    // Team bots carry a face; their boss is the PM bot, named as itself.
    const boss = bossTag(foreman, Boolean(h.look));
    lines.push({ at: h.startedAt, who: `${h.look ? boss : "Foreman"} → ${helperTag(h.badge)}`, text: h.task, color: "#F5C542" });
    if (h.endedAt) {
      if (h.outcome === "home") lines.push({ at: h.endedAt, who: helperTag(h.badge), text: "went home", color: "#BFD8FF" });
      else
        lines.push({
          at: h.endedAt,
          who: `${helperTag(h.badge)} → ${boss}`,
          text: h.result?.split("\n")[0] ?? (h.outcome === "failed" ? "It failed." : "Done."),
          color: h.outcome === "failed" ? "#FF6B57" : "#6FD6A8",
        });
    }
  }
  return lines.sort((a, b) => b.at - a.at).slice(0, FEED_KEPT);
}

function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m`;
}

function Tile({ h, folder, crew, rage, now, depts, reporting, scrapped, onOpen, onFire }: { h: Helper; folder: string; crew: Helper[]; rage: string; now: number; depts: boolean; reporting: boolean; scrapped: boolean; onOpen: () => void; onFire: () => void }) {
  const g = grade(h, crew);
  const v = verdict(h, g);
  const rate = burnRate(h, now);
  const lost = wasted(h, scrapped);
  const top = Math.max(1, ...crew.map((c) => c.tokens));
  const sent = now - h.startedAt < HAND_OUT_MS;
  const back = h.endedAt !== undefined && now - h.endedAt < REPORT_BACK_MS;
  const packet = sent ? "pktdown" : back ? "pktup" : "";
  const packetColor = sent ? "#F5C542" : h.outcome === "failed" ? "#FF3D3D" : "#6FD6A8";
  return (
    <div className={`tile-wrap clockin${h.status === "slipped" ? " gone" : ""}`}>
      <div className="stub">{packet && <span className={packet} style={{ background: packetColor, boxShadow: `0 0 8px ${packetColor}` }} />}</div>
      <button type="button" className="tile" onClick={onOpen} aria-label={`Helper ${h.badge}: ${h.task}, grade ${g}`}>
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
        <span className="mono tile-action ellipsis">{h.status === "working" ? (h.action ? shortPaths(h.action, folder) : "Clocking in…") : h.result?.split("\n")[0] ?? ""}</span>
        <span className="tile-bar" title="Tokens, against the crew's biggest spender">
          <span style={{ width: `${(h.tokens / top) * 100}%`, background: h.status === "working" ? rage : GRADE_COLOR[g] }} />
        </span>
        <span className="mono tile-nums">
          <span>{compactNumber(h.tokens)} tok</span>
          <span className="burn">{rate > 0 ? `${compactNumber(Math.round(rate))}/s` : h.status === "working" ? "…" : "idle"}</span>
          <span>{elapsed(h, now)} · {h.tools} tools</span>
        </span>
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
          {v}
        </span>
        {(g === "F" || g === "D") && canSlip(h) && h.status !== "slipped" && (
          <button type="button" className="fire-now" onClick={onFire}>
            FIRE
          </button>
        )}
      </span>
    </div>
  );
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
}) {
  const crew = shift?.crew ?? [];
  const tokens = crew.reduce((s, h) => s + h.tokens, 0);
  const lost = crew.reduce((s, h) => s + wasted(h, Boolean(shift?.scrapped)), 0);
  const working = crew.filter((h) => h.status === "working").length;
  const finished = crew.filter((h) => h.outcome).length;
  const status = !shift
    ? "Waiting for your order"
    : working
      ? `Delegating · ${working} out on tasks`
      : !shift.done
        ? "Thinking"
        : `Collecting reports · ${finished} of ${crew.length} in`;
  const feed = shift ? chatter(shift, shift.who) : [];

  return (
    <section className="floor drawer" aria-label="The floor">
      <div className="floor-head">
        <span className="disp it">The floor</span>
        <span className="mono dim small">
          {compactNumber(tokens)} tok this shift · <span className="wasted">{compactNumber(lost)} wasted</span>
        </span>
        <span className="grow" />
        <button type="button" className="close filled" aria-label="Close the floor" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="scrolly floor-scroll">
        <div className="foreman-node" style={{ boxShadow: `0 0 0 1.5px ${rage}55, 0 0 30px ${rage}22` }}>
          {face ? <BotPortrait look={face} size={46} /> : <ForemanAvatar provider={project.provider} size={46} />}
          <div className="col gap2">
            <span className="disp it" style={{ color: rage }} title={bossName(project, true)}>
              {status}
            </span>
            <span className="mono tiny dim2" title={project.foreman ? mood : undefined}>
              avg {compactNumber(crew.length ? tokens / crew.length : 0)} tok per helper · <span className="wasted">{compactNumber(lost)} wasted</span>
            </span>
          </div>
        </div>
        <div className="trunk" />
        {crew.length > 0 ? <div className="bus" /> : <div className="dim centre empty-floor">Nobody on the floor. Give the foreman an order and watch them hire.</div>}
        {shift && shift.done && crew.length === 0 && shift.asked && <div className="alone centre">Asked for {shift.asked}. The foreman did it alone.</div>}
        <div className="tiles">
          {crew.map((h) => (
            <Tile
              key={h.id}
              h={h}
              folder={project.folder}
              crew={crew}
              rage={rage}
              now={now}
              depts={project.depts}
              reporting={reporting}
              scrapped={Boolean(shift?.scrapped)}
              onOpen={() => onOpenHelper(h.id)}
              onFire={() => onSlip(h.id)}
            />
          ))}
        </div>
        <div className="chatter" aria-label="Floor chatter">
          <span className="disp it">Floor chatter</span>
          {feed.length === 0 && <span className="dim small">Quiet. Too quiet.</span>}
          {feed.map((c, i) => (
            <div key={i} className="chat-line msgin" style={{ borderLeftColor: c.color }}>
              <span className="row-between">
                <span className="mono tiny strong" style={{ color: c.color }}>
                  {c.who}
                </span>
                <span className="mono tiny faint">{ago(c.at, now)}</span>
              </span>
              <span className="small">{c.text}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
