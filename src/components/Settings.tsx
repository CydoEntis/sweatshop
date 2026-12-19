import { useEffect, useState } from "react";
import { accounts as checkAccounts, errorText, machineCheck, sshHosts, type Account, type Accounts, type MachineStatus, type SshHost } from "../lib/api";
import { newId } from "../lib/floor";
import { comboOf, isMac, showCombo, usable } from "../lib/keys";
import { DEFAULT_KEYS } from "../lib/storage";
import type { EffectsLevel, Keys, Machine, PermissionMode, Settings, UpdateChannel } from "../lib/types";
import type { Updates } from "../lib/useUpdates";
import { Modal } from "./Dialogs";

export type SettingsTab = "general" | "effects" | "keys" | "accounts" | "machines";

const TABS: [SettingsTab, string][] = [
  ["general", "General"],
  ["effects", "Effects"],
  ["keys", "Shortcuts"],
  ["accounts", "Accounts"],
  ["machines", "Machines"],
];

export const PERMISSIONS: { id: PermissionMode; name: string; desc: string; color: string }[] = [
  { id: "acceptEdits", name: "Edit files, ask before anything risky", desc: "The foreman and crew change files in the project. Claude Code asks before other risky commands; Codex stays inside the project folder.", color: "#F5EFE6" },
  { id: "plan", name: "Read only", desc: "Nobody changes anything. Good for questions and plans.", color: "#F5EFE6" },
  { id: "bypassPermissions", name: "Skip all permission checks", desc: "Dangerous. The foreman and crew run any command and change any file on this machine without asking.", color: "#FF6B57" },
];

const EFFECTS: { id: EffectsLevel; name: string; desc: string }[] = [
  { id: "off", name: "Off", desc: "No fire, shaking or flying points. The score still counts." },
  { id: "low", name: "Low", desc: "A smaller fire and gentler shakes." },
  { id: "full", name: "Full", desc: "Everything, at full heat." },
];

type Props = {
  settings: Settings;
  tab: SettingsTab;
  /** The system asks for reduced motion, which turns effects off whatever is picked here. */
  reducedBySystem: boolean;
  onTab: (tab: SettingsTab) => void;
  onChange: (s: Settings) => void;
  onReset: () => void;
  onClose: () => void;
  updates: Updates;
  /** Projects and bots working now, which a restart would stop. */
  working: number;
};

export function SettingsDialog(props: Props) {
  const { settings, tab, onTab, onClose } = props;
  return (
    <Modal label="Settings" width={680} onClose={onClose}>
      <div className="row gap12">
        <h2 className="disp it modal-title grow">Settings</h2>
        <button type="button" className="close bordered" aria-label="Close settings" onClick={onClose}>
          ×
        </button>
      </div>
      <div role="tablist" className="tabs settings-tabs">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => onTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="settings-body">
        {tab === "general" && <General {...props} />}
        {tab === "effects" && <Effects {...props} />}
        {tab === "keys" && <Shortcuts keys={settings.keys} onKeys={(keys) => props.onChange({ ...settings, keys })} />}
        {tab === "accounts" && <AccountsTab />}
        {tab === "machines" && <Machines machines={settings.machines} onMachines={(machines) => props.onChange({ ...settings, machines })} />}
      </div>
    </Modal>
  );
}

function General({ settings, onChange, onReset, onClose, updates, working }: Props) {
  const [armed, setArmed] = useState(false);
  return (
    <div className="col gap14">
      <p className="dim small">Sweatshop runs your own Claude Code and Codex programs with your own logins. It keeps no API keys.</p>
      <fieldset className="perm-set">
        <legend className="strong">Permissions (foreman and crew)</legend>
        {PERMISSIONS.map((o) => (
          <label key={o.id} className={`perm${settings.permissionMode === o.id ? " on" : ""}${o.id === "bypassPermissions" ? " danger" : ""}`}>
            <input type="radio" name="perm" checked={settings.permissionMode === o.id} onChange={() => onChange({ ...settings, permissionMode: o.id })} />
            <span className="col gap2">
              <span className="strong" style={{ color: o.color }}>
                {o.name}
              </span>
              <span className="small dim2">{o.desc}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={settings.sound} onChange={() => onChange({ ...settings, sound: !settings.sound })} />
        Sound effects (clock-ins, stamps, shut up, boiling point)
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.copyOnSelect} onChange={() => onChange({ ...settings, copyOnSelect: !settings.copyOnSelect })} />
        Copy text as soon as you select it (outside the message box)
      </label>
      <h3 className="settings-sub">When a project or bot you aren't looking at finishes or needs you</h3>
      <label className="check">
        <input type="checkbox" checked={settings.notify.inApp} onChange={() => onChange({ ...settings, notify: { ...settings.notify, inApp: !settings.notify.inApp } })} />
        Show a card in the corner of the window
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.notify.desktop} onChange={() => onChange({ ...settings, notify: { ...settings.notify, desktop: !settings.notify.desktop } })} />
        <span className="col gap2">
          System notification and a flashing taskbar icon
          <span className="small dim2">Only while Sweatshop is in the background.</span>
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.notify.sound} onChange={() => onChange({ ...settings, notify: { ...settings.notify, sound: !settings.notify.sound } })} />
        Play a ding
      </label>
      <UpdatesPanel updates={updates} working={working} channel={settings.updateChannel} onChannel={(updateChannel) => onChange({ ...settings, updateChannel })} />
      <h3 className="settings-sub">Voice orders</h3>
      <label className="check">
        <input type="checkbox" checked={settings.voice.on} onChange={() => onChange({ ...settings, voice: { ...settings.voice, on: !settings.voice.on } })} />
        <span className="col gap2">
          Mic button in the message box
          <span className="small dim2">Speech is written down on this computer. The voice model (about 80 MB) downloads from Hugging Face the first time.</span>
        </span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          disabled={!settings.voice.on}
          checked={settings.voice.shoutCaps}
          onChange={() => onChange({ ...settings, voice: { ...settings.voice, shoutCaps: !settings.voice.shoutCaps } })}
        />
        A yelled order comes out in CAPITALS
      </label>
      <div className="row-between">
        <button type="button" className="link warn-link" onClick={() => (armed ? (onReset(), onClose()) : setArmed(true))}>
          {armed ? "Click again: forget every project, score and setting" : "Reset to first launch"}
        </button>
      </div>
    </div>
  );
}

function Effects({ settings, onChange, reducedBySystem }: Props) {
  const off = settings.effects === "off" || reducedBySystem;
  return (
    <div className="col gap14">
      {reducedBySystem && <p className="small note-box">Your system asks for reduced motion, so effects stay off. Change it in your OS settings to bring the fire back.</p>}
      <div className="col gap6">
        <span className="strong">Intensity</span>
        <div className="seg seg-wide" role="radiogroup" aria-label="Effects intensity">
          {EFFECTS.map((e) => (
            <button key={e.id} type="button" role="radio" aria-checked={settings.effects === e.id} className={settings.effects === e.id ? "on" : ""} onClick={() => onChange({ ...settings, effects: e.id })}>
              {e.name}
            </button>
          ))}
        </div>
        <span className="small dim">{EFFECTS.find((e) => e.id === settings.effects)?.desc}</span>
      </div>
      <div className="col gap8" aria-disabled={off} style={{ opacity: off ? 0.45 : 1 }}>
        <label className="check">
          <input type="checkbox" disabled={off} checked={settings.shake} onChange={() => onChange({ ...settings, shake: !settings.shake })} />
          Shake the message box and the screen
        </label>
        <label className="check">
          <input type="checkbox" disabled={off} checked={settings.words} onChange={() => onChange({ ...settings, words: !settings.words })} />
          Big stamped words (SHUT UP, FIRED, banners)
        </label>
        <label className="check">
          <input type="checkbox" disabled={off} checked={settings.popups} onChange={() => onChange({ ...settings, popups: !settings.popups })} />
          Bonus pop-ups beside the chat after each order
        </label>
      </div>
    </div>
  );
}

const ACTIONS: { id: Exclude<keyof Keys, "send">; name: string }[] = [
  { id: "newProject", name: "New project" },
  { id: "shutUp", name: "Shut up (stop the foreman and crew)" },
  { id: "floor", name: "Open or close the floor" },
  { id: "voice", name: "Start or stop a voice order" },
];

function Shortcuts({ keys, onKeys }: { keys: Keys; onKeys: (keys: Keys) => void }) {
  const [listening, setListening] = useState<keyof Keys>();
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      const combo = comboOf(e);
      if (!combo) return;
      e.preventDefault();
      e.stopPropagation();
      if (!usable(combo)) return setProblem(`${showCombo(combo)} types text or is needed by the message box. Use Ctrl or Alt with it.`);
      const taken = ACTIONS.find((a) => a.id !== listening && keys[a.id] === combo);
      if (taken) return setProblem(`${showCombo(combo)} already does "${taken.name}".`);
      setProblem(undefined);
      setListening(undefined);
      onKeys({ ...keys, [listening]: combo });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [keys, listening, onKeys]);

  return (
    <div className="col gap14">
      <div className="col gap4">
        {ACTIONS.map((a) => (
          <div key={a.id} className="key-row">
            <span className="grow">{a.name}</span>
            <button type="button" className={`kbd-btn${listening === a.id ? " on" : ""}`} onClick={() => (setProblem(undefined), setListening(listening === a.id ? undefined : a.id))}>
              {listening === a.id ? "Press keys…" : showCombo(keys[a.id])}
            </button>
            <button type="button" className="link small" disabled={keys[a.id] === DEFAULT_KEYS[a.id]} onClick={() => onKeys({ ...keys, [a.id]: DEFAULT_KEYS[a.id] })}>
              Reset
            </button>
          </div>
        ))}
      </div>
      {problem && <p className="err small">{problem}</p>}
      <div className="col gap6">
        <span className="strong">Sending an order</span>
        <div className="seg seg-wide" role="radiogroup" aria-label="How to send">
          {(
            [
              ["enter", "Enter sends · Shift+Enter new line"],
              ["modEnter", `${isMac ? "⌘" : "Ctrl+"}Enter sends · Enter new line`],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={keys.send === id} className={keys.send === id ? "on" : ""} onClick={() => onKeys({ ...keys, send: id })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="small dim">Esc always closes a menu, a dialog or a helper's session first.</p>
    </div>
  );
}

const HOW_TO: Record<keyof Accounts, { name: string; install: string; signIn: string }> = {
  claude: { name: "Claude Code", install: "npm install -g @anthropic-ai/claude-code", signIn: "claude auth login" },
  codex: { name: "Codex (ChatGPT)", install: "npm install -g @openai/codex", signIn: "codex login" },
  github: { name: "GitHub CLI", install: isMac ? "brew install gh" : "winget install GitHub.cli", signIn: "gh auth login" },
};

function AccountsTab() {
  const [found, setFound] = useState<Accounts>();
  const [problem, setProblem] = useState<string>();
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    setFound(undefined);
    setProblem(undefined);
    checkAccounts().then(
      (a) => live && setFound(a),
      (e: unknown) => live && setProblem(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [tries]);

  return (
    <div className="col gap10">
      <div className="row-between">
        <p className="dim small">What this computer can run, and who each one is signed in as. Sweatshop only reads this.</p>
        <button type="button" className="btn-quiet small-btn" disabled={!found && !problem} onClick={() => setTries(tries + 1)}>
          Check again
        </button>
      </div>
      {problem && <p className="err small">{problem}</p>}
      {(Object.keys(HOW_TO) as (keyof Accounts)[]).map((id) => (
        <AccountRow key={id} id={id} account={found?.[id]} />
      ))}
    </div>
  );
}

function AccountRow({ id, account }: { id: keyof Accounts; account?: Account }) {
  const how = HOW_TO[id];
  const state = !account ? "checking" : !account.installed ? "missing" : account.signedIn ? "in" : account.signedIn === false ? "out" : "unknown";
  const pill = { checking: ["Checking…", "#857B6F"], missing: ["Not installed", "#FF6B57"], in: ["Signed in", "#6FD6A8"], out: ["Signed out", "#FF9F1C"], unknown: ["Installed", "#B3A899"] }[state];
  return (
    <div className="account">
      <div className="row gap10">
        <span className="strong grow">{how.name}</span>
        <span className="pill" style={{ color: pill[1], borderColor: `${pill[1]}66` }}>
          {pill[0]}
        </span>
      </div>
      {account?.who && <span className="small">{account.who}</span>}
      {account?.version && <span className="mono tiny dim">{account.version}</span>}
      {account?.detail && state !== "in" && <span className="tiny dim">{account.detail}</span>}
      {state === "missing" && (
        <span className="small dim">
          Install with <code>{how.install}</code>, then run <code>{how.signIn}</code>.
        </span>
      )}
      {state === "out" && (
        <span className="small dim">
          Run <code>{how.signIn}</code> in a terminal, then check again.
        </span>
      )}
    </div>
  );
}

const MAX_PORT = 65535;

function Machines({ machines, onMachines }: { machines: Machine[]; onMachines: (m: Machine[]) => void }) {
  const [name, setName] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [status, setStatus] = useState<Record<string, MachineStatus | "checking" | string>>({});
  const [hosts, setHosts] = useState<SshHost[]>([]);

  useEffect(() => {
    let live = true;
    // No ssh config is normal; the form below still works.
    sshHosts().then((h) => live && setHosts(h), () => undefined);
    return () => {
      live = false;
    };
  }, []);

  const test = (m: Machine) => {
    setStatus((s) => ({ ...s, [m.id]: "checking" }));
    machineCheck(m.host, m.port).then(
      (r) => setStatus((s) => ({ ...s, [m.id]: r })),
      (e: unknown) => setStatus((s) => ({ ...s, [m.id]: errorText(e) })),
    );
  };

  const portNumber = port.trim() ? Number(port) : undefined;
  const portOk = portNumber === undefined || (Number.isInteger(portNumber) && portNumber > 0 && portNumber <= MAX_PORT);
  const addMachine = (m: Machine) => {
    onMachines([...machines, m]);
    test(m);
  };
  const add = () => {
    const h = host.trim();
    if (!h || !portOk) return;
    addMachine({ id: newId("m"), name: name.trim() || h, host: h, port: portNumber });
    setName("");
    setHost("");
    setPort("");
  };
  const fromConfig = hosts.filter((h) => !machines.some((m) => m.host === h.alias));

  return (
    <div className="col gap14">
      <p className="dim small">
        Add the computers you reach with ssh. If <span className="mono">ssh name</span> works in a terminal, it works here: Sweatshop uses your own ssh config and keys, and never asks for or keeps a
        password. Then pick the machine in the project menu, and the foreman works there.
      </p>
      {machines.length === 0 && <p className="small dim">No machines yet.</p>}
      {machines.map((m) => {
        const st = status[m.id];
        return (
          <div key={m.id} className="account">
            <div className="row gap10">
              <span className="col gap2 grow minw0">
                <span className="strong">{m.name}</span>
                <span className="mono tiny dim">
                  {m.host}
                  {m.port ? `:${m.port}` : ""}
                </span>
              </span>
              <button type="button" className="btn-quiet small-btn" disabled={st === "checking"} onClick={() => test(m)}>
                {st === "checking" ? "Testing…" : "Test"}
              </button>
              <button type="button" className="link small warn-link" onClick={() => onMachines(machines.filter((x) => x.id !== m.id))}>
                Remove
              </button>
            </div>
            {typeof st === "string" && st !== "checking" && <span className="err small">{st}</span>}
            {st && typeof st === "object" && (
              <span className="small">
                {st.reachable ? (
                  <>
                    <span style={{ color: "#6FD6A8" }}>Connected.</span> Claude Code: {st.claude ?? <span className="dim">not found</span>} · Codex: {st.codex ?? <span className="dim">not found</span>} · git:{" "}
                    {st.git ?? <span className="err">not found</span>}
                    {!st.claude && !st.codex && <span className="dim"> Install Claude Code or Codex there and log in once, or the foreman can't start.</span>}
                  </>
                ) : (
                  <span className="err">Couldn't connect: {st.detail || "no answer"}</span>
                )}
              </span>
            )}
          </div>
        );
      })}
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
        <button type="submit" className="btn-light" disabled={!host.trim() || !portOk}>
          Add
        </button>
      </form>
      {fromConfig.length > 0 && (
        <div className="col gap6">
          <span className="menu-label">From your ssh config</span>
          {fromConfig.map((h) => (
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
              <button type="button" className="btn-quiet small-btn" onClick={() => addMachine({ id: newId("m"), name: h.alias, host: h.alias })}>
                Add
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const CHANNELS: { id: UpdateChannel; name: string; desc: string }[] = [
  { id: "stable", name: "Stable", desc: "Releases, when they're ready." },
  { id: "nightly", name: "Nightly", desc: "The latest code, built each night it changed. Less tested." },
];

function UpdatesPanel({ updates, working, channel, onChannel }: { updates: Updates; working: number; channel: UpdateChannel; onChannel: (c: UpdateChannel) => void }) {
  const { offer, installing, error } = updates;
  const pct = installing?.total ? Math.round((100 * installing.done) / installing.total) : undefined;
  return (
    <>
      <h3 className="settings-sub">Updates</h3>
      <div className="col gap8">
        <div className="row gap8 wrap">
          <span className="grow">
            Sweatshop <span className="mono">{updates.version ?? "…"}</span>
            {!offer && !error && updates.checkedAt && <span className="dim2 small"> · up to date</span>}
          </span>
          <button type="button" className="btn-quiet small-btn" disabled={updates.checking || Boolean(installing)} onClick={() => void updates.check()}>
            {updates.checking ? "Checking…" : "Check now"}
          </button>
        </div>
        <div role="radiogroup" aria-label="Update channel" className="row gap8 wrap">
          {CHANNELS.map((c) => (
            <label key={c.id} className={`perm${channel === c.id ? " on" : ""}`} title={c.desc}>
              <input type="radio" name="channel" checked={channel === c.id} onChange={() => onChannel(c.id)} />
              <span className="col gap2">
                <span className="strong">{c.name}</span>
                <span className="small dim2">{c.desc}</span>
              </span>
            </label>
          ))}
        </div>
        {offer && (
          <div className="update-offer col gap6">
            <span>
              <span className="strong">Sweatshop {offer.version}</span> is out.
            </span>
            {offer.notes && <span className="small dim update-notes">{offer.notes}</span>}
            {working > 0 && !installing && (
              <span className="small err">
                {working} {working === 1 ? "chat is" : "chats are"} working. Restarting stops {working === 1 ? "it" : "them"}.
              </span>
            )}
            <button type="button" className="btn-cream" disabled={Boolean(installing)} onClick={() => void updates.install()}>
              {installing ? (pct != null ? `Downloading… ${pct}%` : "Downloading…") : "Install and restart"}
            </button>
          </div>
        )}
        {error && <p className="small dim2">{error}</p>}
      </div>
    </>
  );
}
