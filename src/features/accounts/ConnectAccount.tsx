import { useCallback, useEffect, useState } from "react";
import {
  errorText,
  githubAccount,
  githubRepos,
  openWeb,
  trackerKeyRemove,
  trackerKeySave,
  trackerLinearTeams,
  trackerPlaneProjects,
  type GithubAccount,
} from "../../shared/api";
import { plural } from "../../shared/format";
import { CopyButton, ErrorNote } from "../../shared/ui/ErrorNote";
import { Skeleton } from "../../shared/ui/Skeleton";
import { TrackerLogo } from "../../shared/ui/TrackerLogo";
import { Switch } from "../settings/controls";
import { canFinish, NAMES, readScope, toggleOff, UNITS, writeScope, type ConnectTracker, type KeyedConnection } from "./connections";

const LINEAR_KEYS_URL = "https://linear.app/settings/account/security";
const PLANE_TOKEN_URL = "https://app.plane.so/profile/api-tokens";
const GH_LOGIN = "gh auth login";
const SIGNED_OUT = /auth login|not logged|authentication/i;

type Item = { id: string; name: string };

type Props = {
  tracker: ConnectTracker;
  /** Already connected: opens the manage view, with its switches and Disconnect. */
  connected: boolean;
  /** The person finished, or disconnected; the host goes back or closes. */
  onDone: () => void;
};

/** Connects GitHub, Linear or Plane, or manages one that's connected. Drops into settings, a
 * factory setup step, or a small modal: it fills whatever space it's given. */
export function ConnectAccount({ tracker, connected, onDone }: Props) {
  return (
    <div className="cn col gap14">
      <div className="row gap10">
        <span className="cn-tile">
          <TrackerLogo source={tracker} size={18} />
        </span>
        <h3 className="disp it cn-title">{connected ? `Manage ${NAMES[tracker]}` : `Connect ${NAMES[tracker]}`}</h3>
      </div>
      {tracker === "github" ? <GithubConnect onDone={onDone} /> : <KeyedConnect tracker={tracker} connected={connected} onDone={onDone} />}
    </div>
  );
}

function GithubConnect({ onDone }: { onDone: () => void }) {
  const [found, setFound] = useState<GithubAccount>();
  const [problem, setProblem] = useState<string>();
  const [repos, setRepos] = useState<number>();
  const [again, setAgain] = useState(false);
  const check = useCallback((asked: boolean) => {
    setFound(undefined);
    setProblem(undefined);
    githubAccount().then(
      (a) => {
        setFound(a);
        setAgain(asked && !a.login);
        if (a.login) githubRepos().then((r) => setRepos(r.state === "ok" ? r.repos.length : undefined), () => undefined);
      },
      (e: unknown) => setProblem(errorText(e)),
    );
  }, []);
  useEffect(() => check(false), [check]);
  const signedOut = found && !found.login;
  return (
    <>
      {!found && !problem && <Skeleton rows={2} widths={["40%", "25%"]} label="Checking GitHub" />}
      {problem && <ErrorNote className="small" text={problem} />}
      {found?.login && (
        <div className="cn-ok col gap4">
          <span className="strong">Signed in as @{found.login.replace(/^@/, "")}</span>
          <span className="small dim">
            {repos === undefined ? "Pull requests and issues come through the GitHub CLI." : `It can read ${plural(repos, "repo")}.`} Nothing is stored.
          </span>
        </div>
      )}
      {signedOut && (
        <>
          <div className="cn-notice small">
            {!found.installed
              ? "The GitHub CLI isn't installed. Install it from cli.github.com first."
              : again
                ? "Still not signed in. Run the command in a terminal, then check again."
                : found.problem && !SIGNED_OUT.test(found.problem)
                  ? found.problem
                  : "Not signed in to GitHub on this computer."}
          </div>
          <ol className="cn-steps">
            <li>
              <span className="grow">
                Run <code className="mono">{GH_LOGIN}</code> in a terminal
              </span>
              <CopyButton text={GH_LOGIN} label={`Copy ${GH_LOGIN}`} />
            </li>
            <li>
              <span className="grow">Come back and check</span>
              <button type="button" className="btn-light small-btn" onClick={() => check(true)}>
                Check again
              </button>
            </li>
          </ol>
        </>
      )}
      {found?.login && (
        <div className="row gap10">
          <button type="button" className="btn-light" onClick={onDone}>
            Done
          </button>
        </div>
      )}
    </>
  );
}

function KeyedConnect({ tracker, connected, onDone }: Props & { tracker: KeyedConnection }) {
  const plane = tracker === "plane";
  const name = NAMES[tracker];
  const unit = UNITS[tracker];
  const saved = readScope(tracker);
  const needsScope = plane && connected && !saved.workspace;
  const [stage, setStage] = useState<"key" | "list">(connected && !needsScope ? "list" : "key");
  const [key, setKey] = useState("");
  const [address, setAddress] = useState(saved.address ?? "");
  const [workspace, setWorkspace] = useState(saved.workspace ?? "");
  const [who, setWho] = useState(saved.who);
  const [items, setItems] = useState<Item[]>();
  const [off, setOff] = useState(saved.off);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [confirming, setConfirming] = useState(false);

  const list = useCallback(
    (): Promise<Item[]> =>
      plane
        ? trackerPlaneProjects(address.trim(), workspace.trim()).then((l) => l.map((p) => ({ id: p.identifier, name: p.name })))
        : trackerLinearTeams().then((l) => l.map((t) => ({ id: t.key, name: t.name }))),
    [plane, address, workspace],
  );
  useEffect(() => {
    if (stage !== "list" || items) return;
    list().then(setItems, (e: unknown) => setProblem(errorText(e)));
  }, [stage]); // read once when the list opens, not on every keystroke in a field

  const connect = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const found = await trackerKeySave(tracker, key.trim(), plane ? address.trim() : undefined);
      try {
        setItems(await list());
      } catch (e) {
        if (!connected) await trackerKeyRemove(tracker);
        throw e;
      }
      setWho(found);
      setKey("");
      setStage("list");
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const finish = () => {
    writeScope(tracker, { who, off, address: plane ? address.trim() : undefined, workspace: plane ? workspace.trim() : undefined });
    onDone();
  };
  const disconnect = async () => {
    setBusy(true);
    try {
      await trackerKeyRemove(tracker);
      writeScope(tracker, undefined);
      onDone();
    } catch (e) {
      setProblem(errorText(e));
      setBusy(false);
    }
  };

  if (stage === "key") {
    const ready = key.trim() && (!plane || (address.trim() && workspace.trim()));
    return (
      <form
        className="col gap12"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void connect();
        }}
      >
        {plane ? (
          <>
            <label className="col gap4">
              <span className="small strong">Address</span>
              <input className="field mono" aria-label="Plane address" placeholder="https://plane.example.com" value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
            <label className="col gap4">
              <span className="small strong">Workspace</span>
              <input className="field mono" aria-label="Plane workspace slug" placeholder="acme" value={workspace} onChange={(e) => setWorkspace(e.target.value)} />
            </label>
          </>
        ) : (
          <div className="cn-step row gap10">
            <b className="cn-n">1</b>
            <span className="grow small">Linear → Settings → Security & access → Personal API keys</span>
            <button type="button" className="btn-light small-btn" onClick={() => void openWeb(LINEAR_KEYS_URL)}>
              Open Linear settings
            </button>
          </div>
        )}
        <label className="col gap4">
          <span className="small strong row-between">
            {plane ? "API token" : "2 · Paste the key"}
            {plane && (
              <button type="button" className="wz-edit" onClick={() => void openWeb(PLANE_TOKEN_URL)}>
                Get a token
              </button>
            )}
          </span>
          <input
            className={`field mono${problem ? " cn-bad" : ""}`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            aria-label={`${name} ${plane ? "API token" : "key"}`}
            aria-invalid={problem ? true : undefined}
            placeholder="Kept in this computer's secure store"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          {problem && <span className="cn-error small">{problem}</span>}
        </label>
        <div className="row gap10">
          <button type="submit" className="btn-light" disabled={busy || !ready}>
            {busy ? "Checking…" : "Connect"}
          </button>
        </div>
      </form>
    );
  }

  const allIds = (items ?? []).map((i) => i.id);
  return (
    <>
      <div className="cn-ok col gap4">
        <span className="strong">{who ? `Connected · ${who}` : "Connected"}</span>
        <span className="small dim">Which {unit.many} Sweatshop can read. Its tickets show on the Tickets page.</span>
      </div>
      {problem && <ErrorNote className="small" text={problem} />}
      {!items && !problem && <Skeleton rows={3} widths={["50%", "40%", "45%"]} label={`Reading ${name}`} />}
      {items && (
        <div className="col gap4" role="group" aria-label={`${name} ${unit.many}`}>
          {items.map((i) => (
            <div key={i.id} className="cn-team row gap10">
              <span className="grow">{i.name}</span>
              <span className="mono tiny dim">{i.id}</span>
              <Switch on={!off.includes(i.id)} label={`Read ${i.name}`} onChange={() => setOff(toggleOff(off, i.id))} />
            </div>
          ))}
        </div>
      )}
      {items && !canFinish(allIds, off) && <span className="small cn-error">Leave at least one {unit.one} on.</span>}
      <div className="row gap10">
        <button type="button" className="btn-light" disabled={!items || !canFinish(allIds, off)} onClick={finish}>
          Done
        </button>
        {connected && !confirming && (
          <button type="button" className="btn-quiet cn-danger" onClick={() => setConfirming(true)}>
            Disconnect
          </button>
        )}
      </div>
      {confirming && (
        <div className="cn-confirm col gap8" role="alert">
          <span className="small">Its tickets disappear from Sweatshop, and factories that use it stop taking new work. Nothing changes in {name} itself.</span>
          <div className="row gap10">
            <button type="button" className="btn-light cn-danger-fill" disabled={busy} onClick={() => void disconnect()}>
              Disconnect {name}
            </button>
            <button type="button" className="btn-quiet" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
