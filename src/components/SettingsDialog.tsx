import { useEffect, useState } from "react";
import { clearKey, errorText, keyStatus, listModels, saveKey, type KeySource } from "../lib/api";
import { pickDefaultModel } from "../lib/floor";
import type { PermissionMode, Settings } from "../lib/types";
import { Dialog } from "./Dialog";

const CLAUDE_MODELS = ["fable", "opus", "sonnet", "haiku"];

const PERMISSION_HELP: Record<PermissionMode, string> = {
  acceptEdits: "Edits files on its own; commands outside its allow list are refused.",
  plan: "Read-only: it plans and reports, changes nothing.",
  bypassPermissions: "Runs anything without asking. Only in a folder you can afford to lose.",
};

type Props = {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChange: (settings: Settings) => void;
  keySource: KeySource;
  onKeySource: (source: KeySource) => void;
};

export function SettingsDialog({ open, onClose, settings, onChange, keySource, onKeySource }: Props) {
  const [draftKey, setDraftKey] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const loadModels = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const list = await listModels();
      setModels(list);
      if (!settings.chatModel || !list.includes(settings.chatModel)) {
        onChange({ ...settings, chatModel: pickDefaultModel(list) ?? "" });
      }
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    keyStatus().then(onKeySource, (error: unknown) => setProblem(errorText(error)));
  }, [open, onKeySource]);

  const save = async () => {
    setProblem(undefined);
    try {
      onKeySource(await saveKey(draftKey));
      setDraftKey("");
      await loadModels();
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  const remove = async () => {
    setProblem(undefined);
    try {
      onKeySource(await clearKey());
      setModels([]);
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  const modelChoices = models.includes(settings.chatModel) || !settings.chatModel ? models : [settings.chatModel, ...models];

  return (
    <Dialog open={open} title="Settings" onClose={onClose}>
      <section className="settings-group">
        <h3>ChatGPT (OpenAI API)</h3>
        <p className="muted small">
          {keySource === "env" && "Using OPENAI_API_KEY from the environment."}
          {keySource === "saved" && "An API key is saved on this computer, readable only by you."}
          {keySource === "none" && "No API key yet. It stays on this computer and is never shown again."}
        </p>
        {keySource !== "env" && (
          <div className="field-row">
            <input
              type="password"
              autoComplete="off"
              placeholder={keySource === "saved" ? "Replace the saved key" : "sk-…"}
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              aria-label="OpenAI API key"
            />
            <button type="button" className="btn" onClick={save} disabled={!draftKey.trim()}>
              Save key
            </button>
            {keySource === "saved" && (
              <button type="button" className="btn ghost" onClick={remove}>
                Remove
              </button>
            )}
          </div>
        )}
        <div className="field-row">
          <label className="field">
            Model
            <select
              value={settings.chatModel}
              onChange={(e) => onChange({ ...settings, chatModel: e.target.value })}
              disabled={modelChoices.length === 0}
            >
              {modelChoices.length === 0 && <option value="">Load the list first</option>}
              {modelChoices.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn ghost" onClick={loadModels} disabled={busy || keySource === "none"}>
            {busy ? "Loading…" : "Load models"}
          </button>
        </div>
      </section>

      <section className="settings-group">
        <h3>Claude Code</h3>
        <p className="muted small">Runs your installed claude program with your own login.</p>
        <label className="field">
          Model
          <input
            list="claude-models"
            placeholder="Claude Code's default"
            value={settings.claudeModel}
            onChange={(e) => onChange({ ...settings, claudeModel: e.target.value.trim() })}
          />
          <datalist id="claude-models">
            {CLAUDE_MODELS.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </label>
        <label className="field">
          Permissions
          <select
            value={settings.permissionMode}
            onChange={(e) => onChange({ ...settings, permissionMode: e.target.value as PermissionMode })}
          >
            <option value="acceptEdits">Accept edits</option>
            <option value="plan">Plan only</option>
            <option value="bypassPermissions">Bypass everything (dangerous)</option>
          </select>
        </label>
        <p className={`small ${settings.permissionMode === "bypassPermissions" ? "danger" : "muted"}`}>
          {PERMISSION_HELP[settings.permissionMode]}
        </p>
      </section>

      {problem && <p className="reply-error">{problem}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  );
}
