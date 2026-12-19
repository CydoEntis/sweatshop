import { isWorking, showsSos } from "../lib/floor";
import { compactNumber, dollars, folderName } from "../lib/format";
import { stage } from "../lib/heat";
import { rankFor } from "../lib/score";
import type { Worker } from "../lib/types";
import { Avatar, Logo } from "./Art";

type Props = {
  workers: Worker[];
  selectedId?: string;
  tokens: number;
  costUsd: number;
  score: number;
  combo: number;
  heat: number;
  onSelect: (id: string) => void;
  onHireClaude: () => void;
  onHireChat: () => void;
  onSettings: () => void;
};

/** "SOS" in Morse, tapped on the desk by an overworked worker. */
const SOS = "··· −−− ···";

function Item({ worker, selected, onSelect }: { worker: Worker; selected: boolean; onSelect: () => void }) {
  const working = isWorking(worker);
  const where = worker.provider === "claude" ? folderName(worker.folder) : "Chat desk";
  return (
    <li>
      <button
        type="button"
        className={`item${selected ? " on" : ""}${worker.fired ? " fired" : ""}`}
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
      >
        <Avatar provider={worker.provider} fired={worker.fired} />
        <span className="item-text">
          <span className="item-name">
            Worker {worker.badge}
            {worker.employeeOfTheMonth && (
              <span className="star" title="Employee of the month">
                ★
              </span>
            )}
          </span>
          {showsSos(worker) ? (
            <span className="item-sub sos" title={`Someone is tapping on their desk… (${where})`}>
              {SOS}
            </span>
          ) : (
            <span className="item-sub">{where}</span>
          )}
        </span>
        {working && <span className="busy" title="On the clock" />}
      </button>
    </li>
  );
}

export function Sidebar(props: Props) {
  const { workers, selectedId, onSelect } = props;
  const active = workers.filter((w) => !w.fired);
  const fired = workers.filter((w) => w.fired);
  const rank = rankFor(props.score);
  const heatStage = stage(props.heat);
  return (
    <aside className="side" aria-label="Workers">
      <div className="brand">
        <Logo />
        <span>Sweatshop</span>
      </div>
      <div className="hire">
        <button type="button" className="hire-btn claude" onClick={props.onHireClaude}>
          <span aria-hidden>+</span> Claude Code
        </button>
        <button type="button" className="hire-btn chatgpt" onClick={props.onHireChat}>
          <span aria-hidden>+</span> ChatGPT
        </button>
      </div>
      <nav className="list">
        <h2 className="side-head">On the floor</h2>
        {active.length === 0 && <p className="side-empty">Nobody's clocked in.</p>}
        <ul>
          {active.map((w) => (
            <Item key={w.id} worker={w} selected={w.id === selectedId} onSelect={() => onSelect(w.id)} />
          ))}
        </ul>
        {fired.length > 0 && (
          <details className="slips">
            <summary className="side-head">Pink slips · {fired.length}</summary>
            <ul>
              {fired.map((w) => (
                <Item key={w.id} worker={w} selected={w.id === selectedId} onSelect={() => onSelect(w.id)} />
              ))}
            </ul>
          </details>
        )}
      </nav>
      <div className="timecard">
        <div className="score">
          <span className="score-label">Rage score</span>
          <span className="score-num">{props.score.toLocaleString()}</span>
          <span className="rank">
            {rank.name}
            {props.combo > 1 && <span className="combo">Combo ×{props.combo}</span>}
          </span>
          <span className="rank-bar" title={rank.next ? `Next rank at ${rank.next.toLocaleString()}` : "Top rank"}>
            <span style={{ width: `${rank.progress * 100}%` }} />
          </span>
        </div>
        <div className={`gauge stage-${heatStage.name.toLowerCase()}`}>
          <span className="gauge-label">
            Pressure <b>{heatStage.name}</b>
          </span>
          <span
            className="gauge-bar"
            role="meter"
            aria-label="Pressure"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(props.heat)}
          >
            <span style={{ width: `${props.heat}%` }} />
          </span>
        </div>
        <div className="timecard-row">
          <span title="Tokens the providers reported, fired workers included">
            {compactNumber(props.tokens)} tokens burned
          </span>
          {props.costUsd > 0 && (
            <span title="Claude Code reports cost at API rates, even on a subscription">{dollars(props.costUsd)}</span>
          )}
        </div>
        <button type="button" className="settings-btn" onClick={props.onSettings}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
            <path
              d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm7.4-2.5a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
          Settings
        </button>
      </div>
    </aside>
  );
}
