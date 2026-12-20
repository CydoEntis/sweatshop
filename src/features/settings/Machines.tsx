import { useEffect, useState } from "react";
import { errorText, machineCheck, sshHosts, type MachineStatus, type SshHost } from "../../shared/api";
import type { Machine } from "../../shared/types";
import { newId } from "../projects/floor";
import { ErrorNote } from "../../shared/ui/ErrorNote";

const MAX_PORT = 65535;
const CONNECTED = "#6FD6A8";

/** A machine's last check: its answer, still checking, or why it couldn't be asked. */
type Check = MachineStatus | "checking" | string;

const noAgent = (s: MachineStatus) => !s.claude && !s.codex;

function portOf(text: string): { port?: number; ok: boolean } {
  if (!text.trim()) return { ok: true };
  const port = Number(text);
  return { port, ok: Number.isInteger(port) && port > 0 && port <= MAX_PORT };
}

export function Machines({ machines, onMachines }: { machines: Machine[]; onMachines: (m: Machine[]) => void }) {
  const [status, setStatus] = useState<Record<string, Check>>({});
  const hosts = useSshHosts();

  const test = (m: Machine) => {
    setStatus((s) => ({ ...s, [m.id]: "checking" }));
    machineCheck(m.host, m.port).then(
      (r) => setStatus((s) => ({ ...s, [m.id]: r })),
      (e: unknown) => setStatus((s) => ({ ...s, [m.id]: errorText(e) })),
    );
  };

  // Every machine is checked once when the tab opens, so each row says whether it's online right
  // now; one added later is checked as it's added.
  useEffect(() => {
    for (const m of machines) test(m);
  }, []);

  const addMachine = (m: Machine) => {
    onMachines([...machines, m]);
    test(m);
  };
  const fromConfig = hosts.filter((h) => !machines.some((m) => m.host === h.alias));

  return (
    <div className="col gap14">
      <p className="dim small">
        Add the computers you reach with ssh. If <span className="mono">ssh name</span> works in a terminal, it works here: Sweatshop uses your own ssh config and keys, and never asks for or keeps a
        password. Then pick the machine in the project menu, and the foreman works there.
      </p>
      {machines.length === 0 && <p className="small dim">No machines yet.</p>}
      {machines.map((m) => (
        <MachineCard key={m.id} machine={m} check={status[m.id]} onTest={() => test(m)} onRemove={() => onMachines(machines.filter((x) => x.id !== m.id))} />
      ))}
      <MachineForm onAdd={addMachine} />
      {fromConfig.length > 0 && <SshHosts hosts={fromConfig} onAdd={(h) => addMachine({ id: newId("m"), name: h.alias, host: h.alias })} />}
    </div>
  );
}

/** The hosts in the boss's ssh config. Having none is normal; the form still works. */
function useSshHosts() {
  const [hosts, setHosts] = useState<SshHost[]>([]);
  useEffect(() => {
    let live = true;
    sshHosts().then(
      (h) => live && setHosts(h),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return hosts;
}

function MachineCard({ machine: m, check, onTest, onRemove }: { machine: Machine; check?: Check; onTest: () => void; onRemove: () => void }) {
  return (
    <div className="account">
      <div className="row gap10">
        <span className="col gap2 grow minw0">
          <span className="row gap8">
            <span className="strong">{m.name}</span>
            <MachinePill check={check} />
          </span>
          <span className="mono tiny dim">
            {m.host}
            {m.port ? `:${m.port}` : ""}
          </span>
        </span>
        <button type="button" className="btn-quiet small-btn" disabled={check === "checking"} onClick={onTest}>
          {check === "checking" ? "Checking…" : "Check again"}
        </button>
        <button type="button" className="link small warn-link" onClick={onRemove}>
          Remove
        </button>
      </div>
      {typeof check === "string" && check !== "checking" && <ErrorNote className="small" text={check} />}
      {check && typeof check === "object" && <CheckLine status={check} />}
    </div>
  );
}

/** Online, offline, or being checked, as a dot and a word. */
function MachinePill({ check }: { check?: Check }) {
  const state = check === undefined || check === "checking" ? "checking" : typeof check === "object" && check.reachable ? "online" : "offline";
  const warn = state === "online" && typeof check === "object" && noAgent(check);
  const word = state === "checking" ? "Checking…" : state === "offline" ? "Offline" : warn ? "Online · no agent" : "Online";
  return (
    <span className={`mach-pill ${state}${warn ? " warn" : ""}`}>
      <span className="mach-pill-dot" aria-hidden />
      {word}
    </span>
  );
}

/** What a machine has on it, once it answered. */
function CheckLine({ status: st }: { status: MachineStatus }) {
  const missing = <span className="dim">not found</span>;
  return (
    <span className="small">
      {st.reachable ? (
        <>
          <span style={{ color: CONNECTED }}>Connected.</span> Claude Code: {st.claude ?? missing} · Codex: {st.codex ?? missing} · git: {st.git ?? <span className="err">not found</span>}
          {noAgent(st) && <span className="dim"> Install Claude Code or Codex there and log in once, or the foreman can't start.</span>}
        </>
      ) : (
        <ErrorNote lead="Couldn't connect" text={st.detail || "no answer"} />
      )}
    </span>
  );
}

function MachineForm({ onAdd }: { onAdd: (m: Machine) => void }) {
  const [name, setName] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const typed = portOf(port);
  const add = () => {
    const h = host.trim();
    if (!h || !typed.ok) return;
    onAdd({ id: newId("m"), name: name.trim() || h, host: h, port: typed.port });
    setName("");
    setHost("");
    setPort("");
  };
  return (
    <form
      className="machine-form"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <input className="field" aria-label="Machine name" placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
      <input className="field mono" aria-label="ssh host" placeholder="ssh host, e.g. pi or me@192.168.1.50" value={host} onChange={(e) => setHost(e.target.value)} />
      <input className="field mono port" aria-label="Port" placeholder="22" inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value)} />
      <button type="submit" className="btn-light" disabled={!host.trim() || !typed.ok}>
        Add
      </button>
    </form>
  );
}

function SshHosts({ hosts, onAdd }: { hosts: SshHost[]; onAdd: (h: SshHost) => void }) {
  return (
    <div className="col gap6">
      <span className="menu-label">From your ssh config</span>
      {hosts.map((h) => (
        <div key={h.alias} className="row gap10 ssh-host">
          <span className="col gap2 grow minw0">
            <span className="mono small">{h.alias}</span>
            {(h.hostName || h.user) && (
              <span className="mono tiny dim ellipsis">
                {h.user ? `${h.user}@` : ""}
                {h.hostName ?? h.alias}
              </span>
            )}
          </span>
          <button type="button" className="btn-quiet small-btn" onClick={() => onAdd(h)}>
            Add
          </button>
        </div>
      ))}
    </div>
  );
}
