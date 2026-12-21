import { useEffect, useRef, useState, type ReactNode } from "react";
import { errorText, machineCheck } from "../../shared/api";
import { isMac } from "../../shared/keys";
import type { Machine, Project } from "../../shared/types";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { ONLINE } from "./cards";
import { useDismiss } from "../../shared/ui/useClickAway";
import { PLUS } from "./SideBits";
import { machineOf, THIS_PC } from "./sideView";

/** A machine's online check is reused for this long before the sidebar asks again. */
const CHECK_TTL_MS = 120_000;
const MONITOR = "M3 4h18v12H3zM8 20h8M12 16v4";
const OS_NAME = isMac ? "macOS" : typeof navigator !== "undefined" && /Win/.test(navigator.platform) ? "Windows" : "Linux";
const ALL = "all";
const DOT: Record<Check["state"] | "unknown", string> = { online: ONLINE, offline: "#FF6B57", checking: "#F5C542", unknown: "#5A4F43" };

/** Which machines the sidebar shows: all of them, this one, or one machine's id. */
export type MachineFilter = string;
type Check = { state: "checking" | "online" | "offline"; detail?: string };

const projectsText = (n: number) => `${n} project${n === 1 ? "" : "s"}`;

/** The filter in use: one for a machine that has since been removed would hide everything. */
export const liveFilter = (filter: MachineFilter, machines: readonly Machine[]) => (filter === ALL || filter === THIS_PC || machines.some((m) => m.id === filter) ? filter : ALL);

export const inFilter = (p: Project, filter: MachineFilter) => filter === ALL || machineOf(p) === filter;

/** Your score and rank, then the machines (this PC and the ssh ones, each a filter for the list above). */
export function SideFoot({
  projects,
  machines,
  filter,
  onFilter,
  onAddMachine,
  onSettings,
  update,
  score,
}: {
  projects: Project[];
  machines: Machine[];
  filter: MachineFilter;
  onFilter: (f: MachineFilter) => void;
  onAddMachine: () => void;
  onSettings: () => void;
  update?: { version: string; onOpen: () => void };
  score: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const foot = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const checks = useMachineChecks(open ? machines : []);
  const count = (id: string) => projects.filter((p) => machineOf(p) === id).length;
  const pick = (id: MachineFilter) => {
    onFilter(id);
    setOpen(false);
  };
  const current = filter === THIS_PC ? "This PC" : (machines.find((m) => m.id === filter)?.name ?? "All machines");

  return (
    <div className="side-foot" ref={foot}>
      {open && (
        <MachineMenu
          projects={projects}
          machines={machines}
          checks={checks}
          filter={filter}
          count={count}
          onPick={pick}
          onAddMachine={() => {
            setOpen(false);
            onAddMachine();
          }}
        />
      )}
      {update && (
        <button type="button" className="side-update" title={`Sweatshop ${update.version} is out. Install it from Settings.`} onClick={update.onOpen}>
          Update to {update.version}
        </button>
      )}
      {score}
      <div className="side-bottom">
        <button type="button" className={`mach-switch${open ? " open" : ""}`} aria-haspopup="menu" aria-expanded={open} title="Show the projects on one machine, or on all of them" onClick={() => setOpen(!open)}>
          <span className="sm-icon">
            <Stroke d={filter === THIS_PC ? MONITOR : ICON.server} size={14} />
          </span>
          <span className="sm-text">
            <span className="sm-name">{current}</span>
            <span className="sm-detail">{projectsText(filter === ALL ? projects.length : count(filter))}</span>
          </span>
          <span className="chev" style={{ transform: open ? "rotate(-90deg)" : "rotate(90deg)" }}>
            <Stroke d={ICON.chevron} size={9} width={3.2} />
          </span>
        </button>
        <button type="button" className="side-icon side-gear" aria-label="Settings" title="Settings" onClick={onSettings}>
          <Stroke d={ICON.gear} size={15} />
        </button>
      </div>
    </div>
  );
}

function MachineMenu({
  projects,
  machines,
  checks,
  filter,
  count,
  onPick,
  onAddMachine,
}: {
  projects: Project[];
  machines: Machine[];
  checks: Record<string, Check>;
  filter: MachineFilter;
  count: (id: string) => number;
  onPick: (id: MachineFilter) => void;
  onAddMachine: () => void;
}) {
  return (
    <div className="mach-menu msgin" role="menu" aria-label="Show projects on">
      <MachineRow name="All machines" detail={projectsText(projects.length)} kind="" icon={ICON.server} dot="" on={filter === ALL} onClick={() => onPick(ALL)} />
      <MachineRow name="This PC" detail={`${OS_NAME} · ${projectsText(count(THIS_PC))}`} kind="Local" icon={MONITOR} dot={ONLINE} on={filter === THIS_PC} onClick={() => onPick(THIS_PC)} />
      {machines.map((m) => {
        const c = checks[m.id];
        const offline = c?.state === "offline";
        const state = offline ? "Offline" : c?.state === "checking" ? "Checking…" : m.host;
        return (
          <MachineRow
            key={m.id}
            name={m.name}
            detail={`${state} · ${projectsText(count(m.id))}`}
            tip={offline && c.detail ? `${m.host}: ${c.detail}` : undefined}
            kind="SSH"
            icon={ICON.server}
            dot={DOT[c?.state ?? "unknown"]}
            faded={offline}
            on={filter === m.id}
            onClick={() => onPick(m.id)}
          />
        );
      })}
      <span className="menu-gap" role="separator" />
      <button type="button" role="menuitem" className="menu-item mach-add" onClick={onAddMachine}>
        <Stroke d={PLUS} size={13} width={2.2} />
        Add a machine
      </button>
    </div>
  );
}

function MachineRow({
  name,
  detail,
  tip,
  kind,
  icon,
  dot,
  faded,
  on,
  onClick,
}: {
  name: string;
  detail: string;
  tip?: string;
  kind: string;
  icon: string;
  dot: string;
  faded?: boolean;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" role="menuitemradio" className={`side-machine${on ? " on" : ""}${faded ? " faded" : ""}`} aria-checked={on} title={tip} onClick={onClick}>
      <span className="sm-icon">
        <Stroke d={icon} size={14} />
        {dot && <span className="sm-dot" style={{ background: dot, boxShadow: dot === ONLINE ? `0 0 6px ${dot}` : "none" }} />}
      </span>
      <span className="sm-text">
        <span className="sm-name">{name}</span>
        <span className="sm-detail">{detail}</span>
      </span>
      <span className="mono sm-kind">{kind}</span>
    </button>
  );
}

const addressOf = (m: Machine) => `${m.id}@${m.host}:${m.port ?? ""}`;

/** Asks each ssh machine whether it answers when the list opens, and again once the answer is a couple of minutes old. */
function useMachineChecks(machines: Machine[]): Record<string, Check> {
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const asked = useRef<Record<string, number>>({});
  const list = useRef(machines);
  list.current = machines;
  // The machines' addresses, not the array's identity, decide when to ask.
  const addresses = machines.map(addressOf).join(",");
  useEffect(() => {
    const now = Date.now();
    const set = (id: string, check: Check) => setChecks((c) => ({ ...c, [id]: check }));
    for (const m of list.current) {
      const key = addressOf(m);
      if (now - (asked.current[key] ?? 0) < CHECK_TTL_MS) continue;
      asked.current[key] = now;
      set(m.id, { state: "checking" });
      machineCheck(m.host, m.port).then(
        (s) => set(m.id, { state: s.reachable ? "online" : "offline", detail: s.detail ?? undefined }),
        (e: unknown) => set(m.id, { state: "offline", detail: errorText(e) }),
      );
    }
  }, [addresses]);
  return checks;
}
