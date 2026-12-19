import { crewWorking, isWorking, showsSos } from "../lib/floor";
import { compactNumber, dollars, folderName } from "../lib/format";
import { levelForHeat } from "../lib/heat";
import { LEVELS } from "../lib/rage";
import { rankFor } from "../lib/score";
import type { Project } from "../lib/types";
import { PROVIDER_NAMES } from "./OpenDialog";
import { Avatar, Logo } from "./Art";

type Props = {
  projects: Project[];
  selectedId?: string;
  tokens: number;
  costUsd: number;
  score: number;
  combo: number;
  heat: number;
  onSelect: (id: string) => void;
  onOpen: () => void;
  onSettings: () => void;
};

/** "SOS" in Morse, tapped on the desk by an overworked foreman. */
const SOS = "··· −−− ···";

function status(project: Project): string {
  if (!project.foreman) return "No foreman";
  const crew = crewWorking(project);
  if (crew > 0) return `Foreman ${project.foreman.badge} · ${crew} on the job`;
  return `Foreman ${project.foreman.badge} · ${PROVIDER_NAMES[project.provider]}`;
}

function Item({ project, selected, onSelect }: { project: Project; selected: boolean; onSelect: () => void }) {
  const working = isWorking(project);
  return (
    <li>
      <button
        type="button"
        className={`item${selected ? " on" : ""}${project.foreman ? "" : " vacant"}`}
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        title={project.folder}
      >
        <Avatar provider={project.provider} fired={!project.foreman} />
        <span className="item-text">
          <span className="item-name">{folderName(project.folder)}</span>
          {showsSos(project) ? (
            <span className="item-sub sos" title="Someone is tapping on their desk…">
              {SOS}
            </span>
          ) : (
            <span className="item-sub">{status(project)}</span>
          )}
        </span>
        {working && <span className="busy" title="On the clock" />}
      </button>
    </li>
  );
}

export function Sidebar(props: Props) {
  const { projects, selectedId, onSelect } = props;
  const rank = rankFor(props.score);
  const heatLevel = levelForHeat(props.heat);
  return (
    <aside className="side" aria-label="Projects">
      <div className="brand">
        <Logo />
        <span>Sweatshop</span>
      </div>
      <button type="button" className="open-btn" onClick={props.onOpen}>
        <span aria-hidden>+</span> Open a project
      </button>
      <nav className="list">
        <h2 className="side-head">Floors</h2>
        {projects.length === 0 && <p className="side-empty">No projects open.</p>}
        <ul>
          {projects.map((p) => (
            <Item key={p.id} project={p} selected={p.id === selectedId} onSelect={() => onSelect(p.id)} />
          ))}
        </ul>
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
        <div className={`gauge level-${heatLevel}`}>
          <span className="gauge-label">
            Heat <b>{LEVELS[heatLevel]?.name}</b>
          </span>
          <span
            className="gauge-bar"
            role="meter"
            aria-label="Heat"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(props.heat)}
          >
            <span style={{ width: `${props.heat}%` }} />
          </span>
        </div>
        <div className="timecard-row">
          <span title="Tokens the agents reported, crews and fired foremen included">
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
