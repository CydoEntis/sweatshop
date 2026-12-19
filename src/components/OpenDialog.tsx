import type { Provider } from "../lib/types";
import { Avatar } from "./Art";
import { Dialog } from "./Dialog";

export const PROVIDER_NAMES: Record<Provider, string> = { claude: "Claude Code", codex: "Codex" };

const BLURBS: Record<Provider, string> = {
  claude: "Your claude program, on your Claude login.",
  codex: "Your codex program, on your ChatGPT login.",
};

/** The two foremen on offer: shown in the open-a-project dialog and on the empty floor. */
export function ForemanChoices({ onPick }: { onPick: (provider: Provider) => void }) {
  return (
    <div className="hire-cards">
      {(["claude", "codex"] as const).map((provider) => (
        <button key={provider} type="button" className={`hire-card ${provider}`} onClick={() => onPick(provider)}>
          <Avatar provider={provider} size={40} />
          <span>
            <b>{PROVIDER_NAMES[provider]} foreman</b>
            <small>{BLURBS[provider]}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

type Props = { open: boolean; onClose: () => void; onPick: (provider: Provider) => void };

export function OpenDialog({ open, onClose, onPick }: Props) {
  return (
    <Dialog open={open} title="Open a project" onClose={onClose}>
      <p className="muted small">Pick who runs the floor, then the project folder. You yell at the foreman; the foreman hires the crew.</p>
      <ForemanChoices onPick={onPick} />
      <div className="dialog-actions">
        <button type="button" className="btn ghost" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
