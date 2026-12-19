import type { BossMessage, CrewStatus, Employee, ForemanMessage, Project } from "../lib/types";
import { Avatar } from "./Art";

const STATUS: Record<CrewStatus, string> = {
  working: "Working",
  done: "Done",
  failed: "Failed",
  stopped: "Sent home",
};

type Props = {
  project: Project;
  reply?: ForemanMessage;
  onDismiss: (employeeId: string) => void;
  onPromote: (employeeId: string) => void;
};

/** The boss's words that this crew was hired for. */
function orderFor(project: Project, reply: ForemanMessage): BossMessage | undefined {
  const at = project.messages.findIndex((m) => m.id === reply.id);
  for (let i = at - 1; i >= 0; i--) {
    const m = project.messages[i];
    if (m?.kind === "boss") return m;
  }
  return undefined;
}

function Card({ employee, provider, onDismiss, onPromote }: { employee: Employee; provider: Project["provider"] } & Pick<Props, "onDismiss" | "onPromote">) {
  const finished = employee.status !== "working";
  const last = employee.actions.at(-1);
  return (
    <li className={`employee ${employee.status}${employee.promoted ? " promoted" : ""}`}>
      <div className="employee-head">
        <Avatar provider={provider} crew size={26} />
        <span className="employee-name">
          Employee {employee.badge}
          {employee.promoted && (
            <span className="star" title="Employee of the month">
              ★
            </span>
          )}
        </span>
        <span className={`status ${employee.status}`}>
          {employee.status === "working" && <span className="sweat" aria-hidden />}
          {STATUS[employee.status]}
        </span>
      </div>
      <p className="employee-task">{employee.task}</p>
      {!finished && last && <p className="employee-now">{last}</p>}
      {(employee.actions.length > 0 || employee.summary) && (
        <details className="employee-log">
          <summary>
            {employee.summary ? "Report" : "Work log"}
            {employee.actions.length > 0 && ` · ${employee.actions.length} step${employee.actions.length === 1 ? "" : "s"}`}
          </summary>
          {employee.summary && <p className="employee-summary">{employee.summary}</p>}
          {employee.actions.length > 0 && (
            <ol>
              {employee.actions.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ol>
          )}
        </details>
      )}
      {finished && (
        <div className="employee-actions">
          <button type="button" className="ghost small" onClick={() => onPromote(employee.id)} aria-pressed={Boolean(employee.promoted)}>
            ★ {employee.promoted ? "Demote" : "Employee of the month"}
          </button>
          <button type="button" className="ghost small red" onClick={() => onDismiss(employee.id)}>
            Pink slip
          </button>
        </div>
      )}
    </li>
  );
}

export function CrewPanel({ project, reply, onDismiss, onPromote }: Props) {
  const crew = reply?.crew ?? [];
  const onFloor = crew.filter((e) => !e.dismissed);
  const slips = crew.filter((e) => e.dismissed);
  const working = crew.filter((e) => e.status === "working").length;
  const order = reply && orderFor(project, reply);
  return (
    <aside className="crew" aria-label="Crew">
      <header className="crew-head">
        <h2>Crew</h2>
        {crew.length > 0 && (
          <span className="crew-count">{working > 0 ? `${working} of ${crew.length} working` : `${crew.length} hired`}</span>
        )}
      </header>
      {order && <p className="crew-order" title={order.original}>For: {order.original}</p>}
      {crew.length === 0 ? (
        <div className="crew-empty">
          <p>Nobody hired yet.</p>
          <p className="quiet">The foreman hires helpers when the job is big enough. Turn on Swarm to make them hire a whole team.</p>
        </div>
      ) : (
        <ul className="crew-list">
          {onFloor.map((e) => (
            <Card key={e.id} employee={e} provider={project.provider} onDismiss={onDismiss} onPromote={onPromote} />
          ))}
        </ul>
      )}
      {slips.length > 0 && (
        <details className="slips">
          <summary>Pink slips · {slips.length}</summary>
          <ul>
            {slips.map((e) => (
              <li key={e.id}>
                Employee {e.badge} · {e.task}
              </li>
            ))}
          </ul>
        </details>
      )}
    </aside>
  );
}
