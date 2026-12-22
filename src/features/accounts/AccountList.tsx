import { useEffect, useState } from "react";
import { githubAccount, trackerKeys, type KeyedTracker } from "../../shared/api";
import { TrackerLogo } from "../../shared/ui/TrackerLogo";
import { NAMES, readScope, rowLine, type ConnectTracker } from "./connections";

const TRACKERS: ConnectTracker[] = ["github", "linear", "plane"];
const CONNECTED = "#6FD6A8";
const NOT = "#857B6F";

type Status = { github?: string | null; keyed?: KeyedTracker[] };

/** One row each for GitHub, Linear and Plane: tile, name, who it's connected as or what it needs,
 * a status pill, and Connect or Manage. The flow itself opens elsewhere. */
export function AccountList({ onOpen }: { onOpen: (tracker: ConnectTracker, connected: boolean) => void }) {
  const [status, setStatus] = useState<Status>({});
  useEffect(() => {
    let live = true;
    githubAccount().then(
      (a) => live && setStatus((s) => ({ ...s, github: a.login })),
      () => live && setStatus((s) => ({ ...s, github: null })),
    );
    trackerKeys().then(
      (k) => live && setStatus((s) => ({ ...s, keyed: k })),
      () => live && setStatus((s) => ({ ...s, keyed: [] })),
    );
    return () => {
      live = false;
    };
  }, []);
  const known = (t: ConnectTracker) => (t === "github" ? status.github !== undefined : status.keyed !== undefined);
  const isOn = (t: ConnectTracker) => (t === "github" ? Boolean(status.github) : Boolean(status.keyed?.includes(t)));
  const whoOf = (t: ConnectTracker) => (t === "github" ? (status.github ? `@${status.github.replace(/^@/, "")}` : undefined) : readScope(t).who);
  return (
    <div className="col gap8">
      {TRACKERS.map((t) => {
        const on = isOn(t);
        const color = on ? CONNECTED : NOT;
        return (
          <div key={t} className="set-row">
            <span className="cn-tile">
              <TrackerLogo source={t} size={16} />
            </span>
            <span className="col gap2 grow">
              <span className="strong">{NAMES[t]}</span>
              <span className="small dim">{known(t) ? rowLine(t, on, whoOf(t)) : "Checking…"}</span>
            </span>
            <span className="cn-pill" style={{ color, background: `${color}22` }}>
              {known(t) ? (on ? "Connected" : "Not connected") : "Checking"}
            </span>
            <button type="button" className="btn-light small-btn" disabled={!known(t)} onClick={() => onOpen(t, on)}>
              {on ? "Manage" : "Connect"}
            </button>
          </div>
        );
      })}
    </div>
  );
}
