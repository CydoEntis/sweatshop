import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { previewLaunch } from "../../app/splash";
import { reportError } from "../../shared/problems";
import type { EffectsLevel, PermissionMode, Settings } from "../../shared/types";
import { MASCOT } from "../../shared/ui/Brand";
import { Flame, ICON, Stroke } from "../../shared/ui/Icons";
import { EFFECT_LEVELS } from "../rage/effects";
import { Row, Switch } from "../settings/controls";
import { MachinesTab } from "../settings/MachinesTab";
import { summary, type Facts, type StepId } from "./setup";

type Change = (patch: Partial<Settings>) => void;

const CARDS = [
  { title: "Give orders", body: "Type what you want done. Caps and exclamation marks are welcome.", icon: <Stroke d={ICON.lines} size={16} /> },
  { title: "Watch the floor", body: "See every employee, what it's touching and what it costs, live.", icon: <Stroke d={ICON.factory} size={16} /> },
  { title: "Rage, safely", body: "Effects are only on your screen. Turn them down any time.", icon: <Flame color="currentColor" size={16} /> },
];

export function WelcomeStep() {
  return (
    <>
      <div className="setup-cards">
        {CARDS.map((c, i) => (
          <div key={c.title} className={`setup-card tone${i}`}>
            <span className="setup-card-icon">{c.icon}</span>
            <span className="strong">{c.title}</span>
            <span className="small dim">{c.body}</span>
          </div>
        ))}
      </div>
      <p className="small dim">Takes about a minute. You can change everything later in Settings.</p>
    </>
  );
}

export function MachinesStep({ settings, onChange }: { settings: Settings; onChange: Change }) {
  return <MachinesTab machines={settings.machines} onMachines={(machines) => onChange({ machines })} />;
}

/** Bars for a level: one lit per step up, hotter as it goes. */
function Bars({ level }: { level: number }) {
  return (
    <span className="setup-bars" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <i key={i} className={i < level ? `on lv${level}` : ""} style={{ height: 6 + i * 3 }} />
      ))}
    </span>
  );
}

export function EffectsStep({ settings, reducedBySystem, onChange }: { settings: Settings; reducedBySystem: boolean; onChange: Change }) {
  const level = settings.effects;
  const name = EFFECT_LEVELS.find((l) => l.id === level)?.name ?? level;
  return (
    <>
      <div className="col gap6" role="radiogroup" aria-label="Effects">
        {EFFECT_LEVELS.map((l, i) => (
          <button key={l.id} type="button" role="radio" aria-checked={level === l.id} disabled={reducedBySystem} className={`setup-pick-row${level === l.id ? " on" : ""}`} onClick={() => onChange({ effects: l.id as EffectsLevel })}>
            <Bars level={i} />
            <span className="col gap2 grow">
              <span className="strong">{l.name}</span>
              <span className="small dim">{l.desc}</span>
            </span>
            {level === l.id && (
              <span className="setup-tick" aria-hidden>
                <Stroke d={ICON.tick} size={14} width={3} />
              </span>
            )}
          </button>
        ))}
      </div>
      {reducedBySystem && <p className="small dim">Your system asks for reduced motion, so effects stay off and the launch just fades in. Change it in your OS settings to bring the fire back.</p>}
      <div className="row gap10">
        <button type="button" className="btn-quiet small-btn" onClick={() => void previewLaunch(level)}>
          <Stroke d={ICON.play} size={12} width={2.5} />
          Preview the launch at {name}
        </button>
        <span className="grow" />
        <span className="strong small">Sound effects</span>
        <Switch on={settings.sound} label="Sound effects" onChange={() => onChange({ sound: !settings.sound })} />
      </div>
      <p className="small dim">Themes, fonts and sizes are in Settings, under Look &amp; effects.</p>
    </>
  );
}

const MODES: { id: PermissionMode; name: string; body: string; danger?: boolean }[] = [
  { id: "acceptEdits", name: "Edit files", body: "Edits files freely. Claude Code asks before other risky commands; Codex stays inside the project. The default." },
  { id: "plan", name: "Read only", body: "Nobody changes anything. Good for questions and plans." },
  { id: "bypassPermissions", name: "Full access", body: "Runs anything without asking.", danger: true },
];

export function ProjectsStep({ settings, folder, onFolder, onChange }: { settings: Settings; folder?: string; onFolder: (folder?: string) => void; onChange: Change }) {
  const browse = async () => {
    try {
      const picked = await openDialog({ directory: true, title: "Which project do you want to start with?" });
      if (typeof picked === "string") onFolder(picked);
    } catch (e) {
      reportError("Couldn't open the folder picker", e);
    }
  };
  const mode = settings.permissionMode;
  return (
    <>
      <div className="setup-cards two">
        <button type="button" className={`setup-card pick${folder ? " on" : ""}`} onClick={() => void browse()}>
          <span className="setup-card-icon">
            <Stroke d={ICON.folder} size={16} />
          </span>
          <span className="strong">Open a folder</span>
          <span className="small dim mono-wrap">{folder ?? "Pick a repo that's already here."}</span>
        </button>
        <button type="button" className={`setup-card pick${folder ? "" : " on"}`} aria-pressed={!folder} onClick={() => onFolder(undefined)}>
          <span className="setup-card-icon">
            <Stroke d={ICON.chat} size={16} />
          </span>
          <span className="strong">Start with a chat</span>
          <span className="small dim">No folder yet. Clone from GitHub or open one from the project menu any time.</span>
        </button>
      </div>
      <span className="setup-label">What agents can do without asking</span>
      <div className="setup-cards" role="radiogroup" aria-label="What agents can do without asking">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={`setup-card pick${mode === m.id ? " on" : ""}${m.danger ? " danger" : ""}`} onClick={() => onChange({ permissionMode: m.id })}>
            <span className="strong row gap6">
              {m.danger && <Stroke d={ICON.shield} size={14} width={2.2} />}
              {m.name}
            </span>
            <span className="small dim">{m.body}</span>
          </button>
        ))}
      </div>
      {mode === "bypassPermissions" && <p className="setup-warn bad">Full access lets agents run any command, delete files and push without asking. Only use it on a machine you can wipe.</p>}
    </>
  );
}

export function DoneStep({
  settings,
  facts,
  agentName,
  onGo,
  onFinish,
}: {
  settings: Settings;
  facts: Facts;
  agentName: string;
  onGo: (step: StepId) => void;
  onFinish: (hire: boolean) => void;
}) {
  return (
    <>
      <div className="col gap6">
        {summary(settings, facts, agentName).map((row) => (
          <Row key={row.label} title={row.label}>
            <span className="strong setup-value">{row.value}</span>
            <button type="button" className="link-act small" onClick={() => onGo(row.step)}>
              Change
            </button>
          </Row>
        ))}
      </div>
      <div className="row gap10">
        <button type="button" className="setup-go" onClick={() => onFinish(false)}>
          <Stroke d={ICON.chevron} size={14} width={2.6} />
          Open the floor
        </button>
        <button type="button" className="btn-quiet" onClick={() => onFinish(true)}>
          <Stroke d={ICON.plus} size={14} width={2.4} />
          Hire your first bot
        </button>
      </div>
    </>
  );
}

export const Mascot = ({ size }: { size: number }) => <img className="setup-mascot" src={MASCOT} width={size} height={size} alt="" draggable={false} />;
