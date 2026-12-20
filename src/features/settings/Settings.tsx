import { useEffect, useState } from "react";
import { accounts as checkAccounts, errorText, machineCheck, sshHosts, type Account, type Accounts, type MachineStatus, type SshHost } from "../../shared/api";
import { accountState, HOW_TO } from "../models/accounts";
import { newId } from "../projects/floor";
import { hints, useHintsOn } from "../onboarding/hints";
import { comboOf, isMac, showCombo, usable } from "../../shared/keys";
import { DEFAULT_KEYS } from "../../shared/storage";
import type { Bot } from "../bots/bots";
import type { Keys, Machine, Notify, PermissionMode, Provider, Settings, ToastKind, ToastSpot, UpdateChannel } from "../../shared/types";
import { BotPortrait } from "../bots/BotPortrait";
import { ICON as GLYPHS, Stroke } from "../../shared/ui/Icons";
import { MARK } from "../../shared/ui/Brand";
import type { Updates } from "../updates/useUpdates";
import { Modal } from "../../shared/ui/Dialogs";
import { LookControls } from "./LookControls";
import { Skeleton } from "../../shared/ui/Skeleton";

export type SettingsTab = "general" | "models" | "permissions" | "bots" | "notifications" | "effects" | "keys" | "machines" | "updates";

/** Line icons for the settings nav, drawn on a 24-unit grid. */
const ICON: Record<SettingsTab, string> = {
  general: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z",
  models: "M21 16V8l-9-5-9 5v8l9 5 9-5Z M3.3 7 12 12l8.7-5 M12 22V12",
  permissions: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z",
  bots: "M5 9h14v11H5Z M12 9V5 M9 14h.01 M15 14h.01 M12 3.5a1.5 1.5 0 1 0 0 .01",
  notifications: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.9 1.9 0 0 0 3.4 0",
  effects: "M12 22c4 0 7-3 7-7 0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-3 2-5 5-5 8 0 4 3 7 7 7Z",
  keys: "M3 6h18v12H3Z M7 10h.01 M11 10h.01 M15 10h.01 M7 14h10",
  machines: "M3 4h18v12H3Z M8 20h8 M12 16v4",
  updates: "M12 3v12 M7 10l5 5 5-5 M5 21h14",
};

export const SETTINGS_TABS: { id: SettingsTab; label: string; blurb: string }[] = [
  { id: "general", label: "General", blurb: "How Sweatshop sounds and behaves." },
  { id: "models", label: "Models & keys", blurb: "The agents on this computer and who they're signed in as." },
  { id: "permissions", label: "Permissions", blurb: "What the foreman and crew may do without asking." },
  { id: "bots", label: "Bots", blurb: "Named characters for your chats and bot teams." },
  { id: "notifications", label: "Notifications", blurb: "What pops up, where, and for how long." },
  { id: "effects", label: "Look & effects", blurb: "Theme, UI size, fire, shakes and stamped words." },
  { id: "keys", label: "Shortcuts", blurb: "Keys for the things you do all day." },
  { id: "machines", label: "Machines", blurb: "Other computers your projects can run on, over ssh." },
  { id: "updates", label: "Updates", blurb: "Your version, and where updates come from." },
];

export const PERMISSIONS: { id: PermissionMode; name: string; desc: string; color: string }[] = [
  { id: "acceptEdits", name: "Edit files, ask before anything risky", desc: "The foreman and crew change files in the project. Claude Code asks before other risky commands; Codex stays inside the project folder.", color: "#F5EFE6" },
  { id: "plan", name: "Read only", desc: "Nobody changes anything. Good for questions and plans.", color: "#F5EFE6" },
  { id: "bypassPermissions", name: "Skip all permission checks", desc: "Dangerous. The foreman and crew run any command and change any file on this machine without asking.", color: "#FF6B57" },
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
  bots: Bot[];
  onBreakRoom: () => void;
  onBuildBot: () => void;
  trophies: { got: number; total: number };
  onTrophies: () => void;
  /** Shows a sample notification of this kind where notifications go. */
  onPreview: (kind: ToastKind) => void;
};

export function SettingsDialog(props: Props) {
  const { settings, tab, onTab, onClose, trophies } = props;
  const here = SETTINGS_TABS.find((t) => t.id === tab) ?? SETTINGS_TABS[0]!;
  return (
    <Modal label="Settings" width={980} onClose={onClose}>
      <div className="set">
        <nav className="set-nav" aria-label="Settings sections">
          <h2 className="disp it set-title">Settings</h2>
          {SETTINGS_TABS.map((t) => (
            <button key={t.id} type="button" aria-current={tab === t.id ? "page" : undefined} className={`set-tab${tab === t.id ? " on" : ""}`} onClick={() => onTab(t.id)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={ICON[t.id]} />
              </svg>
              {t.label}
            </button>
          ))}
          <span className="grow" />
          <button type="button" className="set-trophies" onClick={props.onTrophies}>
            <Stroke d={GLYPHS.award} size={18} width={2} />
            <span className="col grow">
              <span className="strong">Achievements</span>
              <span className="mono small">
                {trophies.got} / {trophies.total}
              </span>
            </span>
            <span aria-hidden>›</span>
          </button>
        </nav>
        <div className="set-body scrolly">
          <div className="row gap12 set-head">
            <span className="col gap2 grow">
              <h3 className="disp it set-h">{here.label}</h3>
              <span className="small dim">{here.blurb}</span>
            </span>
            <button type="button" className="close" aria-label="Close settings" onClick={onClose}>
              ×
            </button>
          </div>
          {tab === "general" && <General {...props} />}
          {tab === "models" && <AccountsTab agent={settings.agent} onAgent={(agent) => props.onChange({ ...settings, agent })} />}
          {tab === "permissions" && <Permissions {...props} />}
          {tab === "bots" && <BotsTab {...props} />}
          {tab === "notifications" && <NotificationsTab {...props} />}
          {tab === "effects" && <Effects {...props} />}
          {tab === "keys" && <Shortcuts keys={settings.keys} onKeys={(keys) => props.onChange({ ...settings, keys })} />}
          {tab === "machines" && <Machines machines={settings.machines} onMachines={(machines) => props.onChange({ ...settings, machines })} />}
          {tab === "updates" && <UpdatesPanel updates={props.updates} working={props.working} channel={settings.updateChannel} onChannel={(updateChannel) => props.onChange({ ...settings, updateChannel })} />}
        </div>
      </div>
    </Modal>
  );
}

/** An on/off switch. */
export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`switch${on ? " on" : ""}`} onClick={onChange} />;
}

/** One setting: a title and a line of explanation, with its control on the right. */
function Row({ title, desc, danger, children }: { title: string; desc?: string; danger?: boolean; children?: React.ReactNode }) {
  return (
    <div className={`set-row${danger ? " danger" : ""}`}>
      <span className="col gap2 grow">
        <span className="strong">{title}</span>
        {desc && <span className="small dim">{desc}</span>}
      </span>
      {children}
    </div>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => <h4 className="set-label">{children}</h4>;

function General({ settings, onChange, onReset, onClose }: Props) {
  const [armed, setArmed] = useState(false);
  const flip = (key: "sound" | "copyOnSelect") => onChange({ ...settings, [key]: !settings[key] });
  const hintsOn = useHintsOn();
  return (
    <div className="col gap8">
      <Label>Feel</Label>
      <Row title="Sound" desc="Clock-ins, stamps, shut up, boiling point.">
        <Switch on={settings.sound} label="Sound" onChange={() => flip("sound")} />
      </Row>
      <Row title="Copy when you select" desc="Selecting chat text copies it, like a terminal. Never in the message box.">
        <Switch on={settings.copyOnSelect} label="Copy when you select" onChange={() => flip("copyOnSelect")} />
      </Row>
      <Label>Voice orders</Label>
      <Row title="Mic button in the message box" desc="Speech is written down on this computer. The voice model (about 80 MB) downloads from Hugging Face the first time.">
        <Switch on={settings.voice.on} label="Mic button" onChange={() => onChange({ ...settings, voice: { ...settings.voice, on: !settings.voice.on } })} />
      </Row>
      <Row title="Yelling comes out in CAPITALS" desc="An order you mostly yelled is written in capitals.">
        <Switch on={settings.voice.shoutCaps} disabled={!settings.voice.on} label="Yelling in capitals" onChange={() => onChange({ ...settings, voice: { ...settings.voice, shoutCaps: !settings.voice.shoutCaps } })} />
      </Row>
      <Label>Getting started</Label>
      <Row title="Hints" desc="Short tips beside the thing they're about, each shown once.">
        <button type="button" className="btn-quiet small-btn" onClick={() => hints.reset()}>
          Show them again
        </button>
        <Switch on={hintsOn} label="Hints" onChange={() => hints.setOn(!hintsOn)} />
      </Row>
      <Row title="First-run setup" desc="The welcome screen that checks Claude Code and Codex.">
        <button type="button" className="btn-quiet small-btn" onClick={() => (onChange({ ...settings, onboarded: false }), onClose())}>
          Run it again
        </button>
      </Row>
      <Label>Tone</Label>
      <Row title="The jokes stay in Sweatshop" desc="Rage, slang and personalities only show in Sweatshop's own screens. The work your agents do stays normal code and normal answers." />
      <Label>Start over</Label>
      <Row danger title="Reset to first launch" desc="Forgets every project, chat, bot, score, achievement and setting. Files in your folders stay.">
        <button type="button" className="btn-danger-soft" onClick={() => (armed ? (onReset(), onClose()) : setArmed(true))} onBlur={() => setArmed(false)}>
          {armed ? "Sure? Click again" : "Reset"}
        </button>
      </Row>
    </div>
  );
}

function Permissions({ settings, onChange }: Props) {
  return (
    <fieldset className="perm-set">
      <legend className="sr-only">Permissions for the foreman and crew</legend>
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
  );
}

function BotsTab({ bots, onBreakRoom, onBuildBot }: Props) {
  const staff = bots.filter((b) => b.status !== "fired");
  const count = (s: Bot["status"]) => bots.filter((b) => b.status === s).length;
  return (
    <div className="col gap8">
      <div className="set-row bots-hero">
        <span className="bots-faces">
          {staff.slice(0, 6).map((b) => (
            <BotPortrait key={b.id} look={b.look} size={40} />
          ))}
        </span>
        <span className="col gap2 grow">
          <span className="strong">Bots are always on</span>
          <span className="small dim">They live in the Bots tab of the sidebar. Chat with one, or put a few on a Bot team run by a PM bot.</span>
        </span>
      </div>
      <Label>Your crew</Label>
      <Row title="Break Room" desc={`${staff.length} on staff · ${count("bench")} on the bench · ${count("fired")} fired`}>
        <button type="button" className="btn-cream small-btn" onClick={onBreakRoom}>
          Open
        </button>
      </Row>
      <Row title="Build a bot" desc="Pick a head, eyes, hat and paint, then give them a personality.">
        <button type="button" className="btn-hot small-btn" onClick={onBuildBot}>
          Build
        </button>
      </Row>
      <Label>Good to know</Label>
      <Row title="Personalities change the voice, not the work" desc="A bot talks in character, but the agent underneath still writes normal code. Each bot keeps its own notes file, so it remembers you between chats." />
    </div>
  );
}

const SPOTS: { id: ToastSpot; name: string }[] = [
  { id: "tl", name: "Top left" },
  { id: "tc", name: "Top middle" },
  { id: "tr", name: "Top right" },
  { id: "bl", name: "Bottom left" },
  { id: "bc", name: "Bottom middle" },
  { id: "br", name: "Bottom right" },
];

const KINDS: { id: ToastKind; name: string; desc: string; color: string }[] = [
  { id: "needs", name: "Needs you", desc: "An order failed, or the foreman asked you something.", color: "#FF3D3D" },
  { id: "done", name: "Done", desc: "A crew finished and everything went fine.", color: "#6FD6A8" },
  { id: "bot", name: "Bot messages", desc: "A bot replied in a chat you aren't looking at.", color: "#F5C542" },
  { id: "achievement", name: "Achievements", desc: "You unlocked something. Probably by yelling.", color: "#F5C542" },
];

const STAYS: { secs: number; name: string }[] = [
  { secs: 5, name: "5 seconds" },
  { secs: 9, name: "9 seconds" },
  { secs: 0, name: "Until I close it" },
];

function NotificationsTab({ settings, onChange, onPreview }: Props) {
  const n = settings.notify;
  const set = (patch: Partial<Notify>) => onChange({ ...settings, notify: { ...n, ...patch } });
  const spot = SPOTS.find((s) => s.id === n.spot) ?? SPOTS[2]!;
  return (
    <div className="col gap8">
      <Row title="Where cards show up" desc={`Now: ${spot.name}. Bottom spots sit above the message box, so they never cover what you're typing.`}>
        <div className="spot-pick" role="radiogroup" aria-label="Where notifications show up">
          {SPOTS.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={n.spot === s.id} aria-label={s.name} title={s.name} className={`spot${n.spot === s.id ? " on" : ""}`} onClick={() => set({ spot: s.id })} />
          ))}
        </div>
      </Row>
      <Row title="Cards in the window" desc="Off hides every card below, but the dots in the sidebar stay.">
        <Switch on={n.inApp} label="Cards in the window" onChange={() => set({ inApp: !n.inApp })} />
      </Row>
      <Label>What to tell me about</Label>
      {KINDS.map((k) => (
        <div key={k.id} className="set-row" style={{ opacity: n.inApp ? 1 : 0.5 }}>
          <span className="dot" style={{ background: k.color }} />
          <span className="col gap2 grow">
            <span className="strong">{k.name}</span>
            <span className="small dim">{k.desc}</span>
          </span>
          <button type="button" className="btn-quiet small-btn" disabled={!n.inApp} onClick={() => onPreview(k.id)}>
            Show me
          </button>
          <Switch on={n.kinds[k.id]} label={k.name} disabled={!n.inApp} onChange={() => set({ kinds: { ...n.kinds, [k.id]: !n.kinds[k.id] } })} />
        </div>
      ))}
      <Label>Stay on screen</Label>
      <div className="seg" role="radiogroup" aria-label="How long cards stay">
        {STAYS.map((s) => (
          <button key={s.secs} type="button" role="radio" aria-checked={n.staySecs === s.secs} className={n.staySecs === s.secs ? "on" : ""} onClick={() => set({ staySecs: s.secs })}>
            {s.name}
          </button>
        ))}
      </div>
      <Label>Also</Label>
      <Row title="Play a ding" desc="When a project or bot you aren't looking at finishes.">
        <Switch on={n.sound} label="Play a ding" onChange={() => set({ sound: !n.sound })} />
      </Row>
      <Row title="System notifications" desc="A notification from your OS and a flashing taskbar icon, only while Sweatshop is in the background.">
        <Switch on={n.desktop} label="System notifications" onChange={() => set({ desktop: !n.desktop })} />
      </Row>
    </div>
  );
}

function Effects({ settings, onChange, reducedBySystem }: Props) {
  const off = settings.effects === "off" || reducedBySystem;
  return (
    <div className="col gap14">
      <LookControls look={settings} reducedBySystem={reducedBySystem} onChange={(patch) => onChange({ ...settings, ...patch })} />
      <div className="col gap8" aria-disabled={off} style={{ opacity: off ? 0.45 : 1 }}>
        <Row title="Shake" desc="The message box and the screen shake when you rage.">
          <Switch on={settings.shake} label="Shake" disabled={off} onChange={() => onChange({ ...settings, shake: !settings.shake })} />
        </Row>
        <Row title="Stamped words" desc="SHUT UP, FIRED and the banners, big across the screen.">
          <Switch on={settings.words} label="Stamped words" disabled={off} onChange={() => onChange({ ...settings, words: !settings.words })} />
        </Row>
        <Row title="Bonus pop-ups" desc="The points you earned, beside the chat after each order.">
          <Switch on={settings.popups} label="Bonus pop-ups" disabled={off} onChange={() => onChange({ ...settings, popups: !settings.popups })} />
        </Row>
      </div>
    </div>
  );
}

const ACTIONS: { id: Exclude<keyof Keys, "send">; name: string }[] = [
  { id: "palette", name: "Command palette (jump anywhere, run anything)" },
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

function AccountsTab({ agent, onAgent }: { agent: Provider; onAgent: (agent: Provider) => void }) {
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
        <p className="dim small">Sweatshop runs your own programs with your own logins and keeps no API keys.</p>
        <button type="button" className="btn-quiet small-btn" disabled={!found && !problem} onClick={() => setTries(tries + 1)}>
          Check again
        </button>
      </div>
      {problem && <p className="err small">{problem}</p>}
      {(Object.keys(HOW_TO) as (keyof Accounts)[]).map((id) => (
        <AccountRow key={id} id={id} account={found?.[id]} />
      ))}
      <Row title="New projects start with" desc="The foreman's agent on a new project. You can switch it per project in the model menu.">
        <span className="seg" role="radiogroup" aria-label="New projects start with">
          {(["claude", "codex"] as const).map((id) => (
            <button key={id} type="button" role="radio" aria-checked={agent === id} className={agent === id ? "on" : ""} onClick={() => onAgent(id)}>
              {id === "claude" ? "Claude Code" : "Codex"}
            </button>
          ))}
        </span>
      </Row>
    </div>
  );
}

function AccountRow({ id, account }: { id: keyof Accounts; account?: Account }) {
  const how = HOW_TO[id];
  const state = accountState(account);
  const pill = { checking: ["Checking…", "#857B6F"], missing: ["Not installed", "#FF6B57"], in: ["Signed in", "#6FD6A8"], out: ["Signed out", "#FF9F1C"], unknown: ["Installed", "#B3A899"] }[state];
  return (
    <div className="account">
      <div className="row gap10">
        <span className="strong grow">{how.name}</span>
        <span className="pill" style={{ color: pill[1], borderColor: `${pill[1]}66` }}>
          {pill[0]}
        </span>
      </div>
      {state === "checking" && <Skeleton rows={2} widths={["40%", "25%"]} label={`Checking ${how.name}`} />}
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

/** Online, offline, or being checked, as a dot and a word. */
function MachinePill({ status }: { status: MachineStatus | "checking" | string | undefined }) {
  const state = status === undefined || status === "checking" ? "checking" : typeof status === "object" && status.reachable ? "online" : "offline";
  const word = state === "checking" ? "Checking…" : state === "online" ? (typeof status === "object" && !status.claude && !status.codex ? "Online · no agent" : "Online") : "Offline";
  return (
    <span className={`mach-pill ${state}${state === "online" && typeof status === "object" && !status.claude && !status.codex ? " warn" : ""}`}>
      <span className="mach-pill-dot" aria-hidden />
      {word}
    </span>
  );
}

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

  // Every machine is checked once when the tab opens, so each row says whether it's online right
  // now; one added later is checked as it's added.
  useEffect(() => {
    for (const m of machines) test(m);
  }, []);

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
                <span className="row gap8">
                  <span className="strong">{m.name}</span>
                  <MachinePill status={st} />
                </span>
                <span className="mono tiny dim">
                  {m.host}
                  {m.port ? `:${m.port}` : ""}
                </span>
              </span>
              <button type="button" className="btn-quiet small-btn" disabled={st === "checking"} onClick={() => test(m)}>
                {st === "checking" ? "Checking…" : "Check again"}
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

/** How long ago, in words, for "checked 5 minutes ago". */
function sinceText(at: number, now: number): string {
  const mins = Math.floor((now - at) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} ago`;
}

function UpdatesPanel({ updates, working, channel, onChannel }: { updates: Updates; working: number; channel: UpdateChannel; onChannel: (c: UpdateChannel) => void }) {
  const { offer, installing, error } = updates;
  const pct = installing?.total ? Math.round((100 * installing.done) / installing.total) : undefined;
  const status = updates.checking ? "Checking for updates…" : offer ? `Version ${offer.version} is ready to install` : error ? "Couldn't check for updates" : updates.checkedAt ? "You're up to date" : "Not checked yet";
  return (
    <div className="col gap12">
      <div className={`update-hero${offer ? " ready" : ""}`}>
        <img className="update-mark" src={MARK} alt="" draggable={false} />
        <span className="col gap4 grow minw0">
          <span className="row gap8 wrap">
            <span className="disp it update-name">Sweatshop</span>
            <span className="mono update-ver">{updates.version ?? "…"}</span>
            <span className={`update-channel ${channel}`}>{CHANNELS.find((c) => c.id === channel)?.name}</span>
          </span>
          <span className={`update-status${offer ? " ready" : error ? " err" : ""}`}>{status}</span>
          {updates.checkedAt && !updates.checking && <span className="tiny dim2">Checked {sinceText(updates.checkedAt, Date.now())}. Sweatshop checks again every hour.</span>}
        </span>
        <button type="button" className="btn-quiet" disabled={updates.checking || Boolean(installing)} onClick={() => void updates.check()}>
          {updates.checking ? "Checking…" : "Check now"}
        </button>
      </div>
      {error && <p className="small err update-error">{error}</p>}
      {offer && (
        <div className="update-offer col gap8">
          <span className="strong">What's new in {offer.version}</span>
          {offer.notes ? <span className="small dim update-notes">{offer.notes}</span> : <span className="small dim2">No notes for this one.</span>}
          {working > 0 && !installing && (
            <span className="small err">
              {working} {working === 1 ? "chat is" : "chats are"} working. Restarting stops {working === 1 ? "it" : "them"}.
            </span>
          )}
          {installing && (
            <span className="update-bar" aria-hidden>
              <span style={{ width: `${pct ?? 8}%` }} />
            </span>
          )}
          <button type="button" className="btn-cream update-go" disabled={Boolean(installing)} onClick={() => void updates.install()}>
            {installing ? (pct != null ? `Downloading… ${pct}%` : "Downloading…") : "Install and restart"}
          </button>
        </div>
      )}
      <Label>Update channel</Label>
      <div className="channel-picks" role="radiogroup" aria-label="Update channel">
        {CHANNELS.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={channel === c.id} className={`channel-pick${channel === c.id ? " on" : ""}`} onClick={() => onChannel(c.id)}>
            <span className="opt-dot" aria-hidden />
            <span className="col gap2">
              <span className="strong">{c.name}</span>
              <span className="small dim">{c.desc}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
