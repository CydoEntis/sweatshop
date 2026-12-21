import { useCallback, useEffect, useState } from "react";
import { errorText, trackerKeyRemove, trackerKeys, trackerKeySave, type KeyedTracker } from "../../shared/api";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { TrackerLogo } from "../../shared/ui/TrackerLogo";

const TRACKERS: { id: KeyedTracker; name: string; where: string }[] = [
  { id: "linear", name: "Linear", where: "Linear → Settings → Security & access → Personal API keys" },
  { id: "plane", name: "Plane", where: "Plane → Profile settings → Personal access tokens" },
];
const SAVED = "#6FD6A8";
const NONE = "#857B6F";

/** Keys for listing Linear and Plane tickets in the factory. They go straight to this
 * computer's secure store; this screen only ever learns whether one is saved. */
export function TrackerKeys() {
  const [saved, setSaved] = useState<KeyedTracker[]>();
  const [problem, setProblem] = useState<string>();
  const load = useCallback(() => {
    trackerKeys()
      .then(setSaved)
      .catch((e: unknown) => setProblem(errorText(e)));
  }, []);
  useEffect(load, [load]);
  return (
    <div className="col gap10">
      <p className="dim small">To pick Linear or Plane tickets in the factory, add a key. It's kept in this computer's secure store, never in a file, and only read when tickets are listed.</p>
      {problem && <ErrorNote className="small" text={problem} />}
      {TRACKERS.map((t) => (
        <KeyRow key={t.id} tracker={t} saved={saved?.includes(t.id)} onChange={load} />
      ))}
    </div>
  );
}

function KeyRow({ tracker, saved, onChange }: { tracker: (typeof TRACKERS)[number]; saved?: boolean; onChange: () => void }) {
  const [key, setKey] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const plane = tracker.id === "plane";
  const run = (work: Promise<unknown>) => {
    setBusy(true);
    setProblem(undefined);
    work
      .then(onChange)
      .catch((e: unknown) => setProblem(errorText(e)))
      .finally(() => setBusy(false));
  };
  const save = () =>
    run(
      trackerKeySave(tracker.id, key, plane ? address : undefined).then((name) => {
        setWho(name);
        setKey("");
      }),
    );
  const remove = () => run(trackerKeyRemove(tracker.id).then(() => setWho(undefined)));
  const color = saved ? SAVED : NONE;
  return (
    <div className="account">
      <div className="row gap10">
        <TrackerLogo source={tracker.id} size={16} />
        <span className="strong grow">{tracker.name}</span>
        {saved !== undefined && (
          <span className="pill" style={{ color, borderColor: `${color}66` }}>
            {saved ? "Key saved" : "No key"}
          </span>
        )}
        {saved && (
          <button type="button" className="icon-btn" aria-label={`Remove the ${tracker.name} key`} title="Remove the key" disabled={busy} onClick={remove}>
            <Stroke d={ICON.close} size={14} />
          </button>
        )}
      </div>
      {who && <span className="small">Saved for {who}.</span>}
      <form
        className="tracker-key-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (key.trim()) save();
        }}
      >
        {plane && <input className="field mono" aria-label="Plane address" placeholder="https://plane.example.com" value={address} onChange={(e) => setAddress(e.target.value)} />}
        <input
          className="field mono"
          type="password"
          autoComplete="off"
          spellCheck={false}
          aria-label={`${tracker.name} key`}
          placeholder={saved ? "Paste a new key to replace it" : "Paste your key"}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <button type="submit" className="btn-light" disabled={busy || !key.trim() || (plane && !address.trim())}>
          {busy ? "Checking…" : "Save"}
        </button>
      </form>
      <span className="tiny dim">{tracker.where}. The key is tried before it's saved.</span>
      {problem && <ErrorNote className="small" text={problem} />}
    </div>
  );
}
