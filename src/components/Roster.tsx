import { isWorking, showsSos } from "../lib/floor";
import { compactNumber, folderName, providerLabel } from "../lib/format";
import type { Worker } from "../lib/types";

type Props = {
  workers: Worker[];
  selectedId?: string;
  onSelect: (id: string) => void;
  onHireClaude: () => void;
  onHireChat: () => void;
};

/** "SOS" in Morse, tapped on the desk by an overworked worker. */
const SOS = "··· −−− ···";

function WorkerCard({ worker, selected, onSelect }: { worker: Worker; selected: boolean; onSelect: () => void }) {
  const working = isWorking(worker);
  const state = worker.fired ? "fired" : working ? "working" : "idle";
  return (
    <li>
      <button
        type="button"
        className={`worker-card ${state}${selected ? " selected" : ""}`}
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
      >
        <span className={`chip ${worker.provider}`}>{providerLabel(worker.provider)}</span>
        <span className="worker-name">
          Worker #{worker.badge}
          {worker.employeeOfTheMonth && (
            <span className="star" title="Employee of the month">
              ★
            </span>
          )}
        </span>
        {worker.folder && <span className="worker-folder">{folderName(worker.folder)}</span>}
        <span className="worker-foot">
          <span className={`lamp ${state}`} aria-hidden />
          <span className="worker-state">{state === "working" ? "ON THE CLOCK" : state.toUpperCase()}</span>
          <span className="worker-tokens">{compactNumber(worker.tokens)} tok</span>
        </span>
        {showsSos(worker) && (
          <span className="sos" title="Someone is tapping on their desk…">
            {SOS}
          </span>
        )}
      </button>
    </li>
  );
}

export function Roster({ workers, selectedId, onSelect, onHireClaude, onHireChat }: Props) {
  const onFloor = workers.filter((w) => !w.fired);
  const fired = workers.filter((w) => w.fired);
  return (
    <aside className="roster" aria-label="Workers">
      <h2 className="section-title">The floor</h2>
      <div className="hire-row">
        <button type="button" className="btn hire" onClick={onHireClaude}>
          + Claude Code
        </button>
        <button type="button" className="btn hire" onClick={onHireChat}>
          + ChatGPT
        </button>
      </div>
      {onFloor.length === 0 && <p className="muted small">Nobody's clocked in. Hire someone.</p>}
      <ul className="worker-list">
        {onFloor.map((w) => (
          <WorkerCard key={w.id} worker={w} selected={w.id === selectedId} onSelect={() => onSelect(w.id)} />
        ))}
      </ul>
      {fired.length > 0 && (
        <details className="pink-slips">
          <summary className="section-title">Pink slips ({fired.length})</summary>
          <ul className="worker-list">
            {fired.map((w) => (
              <WorkerCard key={w.id} worker={w} selected={w.id === selectedId} onSelect={() => onSelect(w.id)} />
            ))}
          </ul>
        </details>
      )}
    </aside>
  );
}
