import type { PermissionMode, Settings } from "../lib/types";
import { Dialog } from "./Dialog";

const CLAUDE_MODELS = ["fable", "opus", "sonnet", "haiku"];

const PERMISSION_HELP: Record<PermissionMode, string> = {
  acceptEdits:
    "Edits files in the project on their own. Claude Code refuses commands outside its allow list; Codex runs commands sandboxed to the project.",
  plan: "Read-only: they look, plan and report, and change nothing.",
  bypassPermissions: "Runs anything, anywhere, without asking. Only in a folder you can afford to lose.",
};

type Props = {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChange: (settings: Settings) => void;
};

/** A model name the agent's own program understands; blank means its default. */
const cleanModel = (value: string) => value.trim();

export function SettingsDialog({ open, onClose, settings, onChange }: Props) {
  return (
    <Dialog open={open} title="Settings" onClose={onClose}>
      <p className="muted small">
        Sweatshop runs the agents' own programs with your own logins. Nothing is sent anywhere else.
      </p>
      <section className="settings-group">
        <h3>Claude Code</h3>
        <label className="field">
          Model
          <input
            list="claude-models"
            placeholder="Claude Code's default"
            value={settings.claudeModel}
            onChange={(e) => onChange({ ...settings, claudeModel: cleanModel(e.target.value) })}
          />
          <datalist id="claude-models">
            {CLAUDE_MODELS.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </label>
      </section>

      <section className="settings-group">
        <h3>Codex</h3>
        <label className="field">
          Model
          <input
            placeholder="Codex's default"
            value={settings.codexModel}
            onChange={(e) => onChange({ ...settings, codexModel: cleanModel(e.target.value) })}
          />
        </label>
      </section>

      <section className="settings-group">
        <h3>What foremen may do</h3>
        <label className="field">
          Permissions
          <select
            value={settings.permissionMode}
            onChange={(e) => onChange({ ...settings, permissionMode: e.target.value as PermissionMode })}
          >
            <option value="acceptEdits">Edit the project</option>
            <option value="plan">Read only</option>
            <option value="bypassPermissions">Anything goes (dangerous)</option>
          </select>
        </label>
        <p className={`small ${settings.permissionMode === "bypassPermissions" ? "danger" : "muted"}`}>
          {PERMISSION_HELP[settings.permissionMode]}
        </p>
      </section>

      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  );
}
