import { showCombo } from "../../shared/keys";
import type { PermissionMode, Project, RageLevel } from "../../shared/types";
import { AgentLogo, AngryFlame, ICON, PROVIDERS, Stroke } from "../../shared/ui/Icons";
import { Select } from "../../shared/ui/Select";
import { PERMISSIONS } from "../settings/Permissions";
import { modelLabel } from "../models/models";
import { LEVELS } from "../rage/rage";
import type { Live } from "./live";
import type { ModId, ModToken } from "./mods";

export function ImageButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="img-btn" aria-label="Attach pictures" title="Attach pictures" onClick={onClick}>
      <Stroke d={ICON.image} size={17} />
    </button>
  );
}

/** The foreman's agent, model and reasoning, opening the menu that changes them. */
export function ModelChip({ project, open, onToggle }: { project: Project; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="model-chip" data-menu aria-expanded={open} title="Agent, model and reasoning" onClick={onToggle}>
      <AgentLogo provider={project.provider} size={14} />
      <span className="sr-only">{PROVIDERS[project.provider].label}</span>
      {modelLabel(project)}
      <Stroke d={ICON.up} size={10} width={2.5} />
    </button>
  );
}

/** How much this chat's foreman may do on its own; it applies from the next order. */
export function ModePicker({ mode, onPick }: { mode: PermissionMode; onPick: (mode: PermissionMode) => void }) {
  return (
    <span className={`mode-pick${mode === "bypassPermissions" ? " danger" : ""}`}>
      <Select label="Permission mode" value={mode} options={PERMISSIONS.map((o) => ({ value: o.id, name: o.short, desc: o.desc }))} onChange={onPick} />
    </span>
  );
}

export function ModTokens({ tokens, onRemove }: { tokens: ModToken[]; onRemove: (id: ModId) => void }) {
  if (!tokens.length) return null;
  return (
    <span className="mods">
      {tokens.map((t) => (
        <span key={t.id} className="mono mod-token">
          {t.text}
          <button type="button" aria-label={`Remove ${t.text}`} onClick={() => onRemove(t.id)}>
            ×
          </button>
        </span>
      ))}
    </span>
  );
}

export function RageOn() {
  return (
    <span className="rage-on" role="status">
      <AngryFlame size={13} />
      RAGE MODE
    </span>
  );
}

export function FloorButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`floor-btn${open ? " on" : ""}`} aria-pressed={open} title="Open the floor: watch the foreman and crew" onClick={onToggle}>
      <Stroke d={ICON.floor} size={15} width={2.2} />
      Floor
    </button>
  );
}

const SendArrow = () => <Stroke d={ICON.send} size={17} width={2.4} />;

/** Send when the foreman is free; stop it while it works, with a queue button once there's something to queue. */
export function SendButtons({
  level,
  busy,
  stopping,
  hasWords,
  canSend,
  live = { live: false, why: "" },
  sendKey,
  shutUpKey,
  onSubmit,
  onStop,
}: {
  level: RageLevel;
  busy: boolean;
  stopping: boolean;
  hasWords: boolean;
  canSend: boolean;
  /** Whether a message sent now reaches the busy foreman at once, and if not, why it waits. */
  live?: Live;
  sendKey: string;
  shutUpKey: string;
  onSubmit: () => void;
  onStop: () => void;
}) {
  if (!busy) {
    return (
      <button type="button" className={`send-btn${hasWords ? " ready" : ""}`} disabled={!canSend} aria-label={`Send (${sendKey})`} title={`Send (${sendKey})`} onClick={onSubmit}>
        <SendArrow />
      </button>
    );
  }
  const stop = `${LEVELS[level].stop} (${showCombo(shutUpKey)})`;
  return (
    <>
      {hasWords && (
        <button
          type="button"
          className={`send-btn ready${live.live ? " live-btn" : " queue-btn"}`}
          aria-label={live.live ? `Message the foreman (${sendKey})` : `Queue it (${sendKey})`}
          title={live.live ? `Message the foreman now: it answers while the employees keep working (${sendKey}). Stop still stops everything.` : `Queue it: sent when the foreman is done. ${live.why} (${sendKey})`}
          onClick={onSubmit}
        >
          <SendArrow />
        </button>
      )}
      <button type="button" className={`stop-btn${level >= 2 ? " hot" : ""}`} disabled={stopping} aria-label={stop} title={stop} onClick={onStop}>
        <span />
      </button>
    </>
  );
}
