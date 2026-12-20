import type { Provider, SandboxMode } from "../../shared/types";
import { OptRow } from "../composer/OptRow";
import { SANDBOX_MODES, unavailable } from "./sandbox";
import { useContainerStatus } from "./useContainerStatus";
import { useSandboxSupport } from "./useSandboxSupport";

/** The three ways to fence an agent in, each with why it can't be picked here when it can't. */
export function SandboxMenu({ mode, provider, remote, onPick }: { mode: SandboxMode; provider: Provider; remote: boolean; onPick: (mode: SandboxMode) => void }) {
  const support = useSandboxSupport();
  const { docker } = useContainerStatus();
  return (
    <div className="col" role="radiogroup" aria-label="Sandbox">
      {SANDBOX_MODES.map((m) => {
        const why = unavailable(m.id, { provider, remote, support, docker });
        const notReady = m.id === "docker" && !why && docker?.why;
        return (
          <OptRow
            key={m.id}
            on={mode === m.id}
            title={m.title}
            desc={why ?? (notReady ? `${m.desc} ${docker.running ? "Build it once in Settings → Permissions." : `${docker.engine ?? "Docker"} isn't running.`}` : m.desc)}
            disabled={Boolean(why)}
            onPick={() => onPick(m.id)}
          />
        );
      })}
    </div>
  );
}
