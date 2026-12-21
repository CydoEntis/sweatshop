import type { PermissionMode } from "../../shared/types";
import { useState } from "react";
import { containerBuild, errorText } from "../../shared/api";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { SandboxMenu } from "../sandbox/SandboxMenu";
import { useContainerStatus } from "../sandbox/useContainerStatus";
import { Row, type Edit } from "./controls";

export const PERMISSIONS: { id: PermissionMode; short: string; name: string; desc: string; color: string }[] = [
  {
    id: "acceptEdits",
    short: "Accept edits",
    name: "Edit files, ask before anything risky",
    desc: "The foreman and crew change files in the project. Claude Code asks before other risky commands; Codex stays inside the project folder.",
    color: "#F5EFE6",
  },
  { id: "auto", short: "Auto", name: "Auto", desc: "Claude Code judges each risky step itself and blocks the unsafe ones; it needs a model and plan that offer auto mode. Codex stays inside the project folder.", color: "#F5EFE6" },
  { id: "plan", short: "Plan", name: "Read only", desc: "Nobody changes anything. Good for questions and plans.", color: "#F5EFE6" },
  { id: "bypassPermissions", short: "Bypass permissions", name: "Skip all permission checks", desc: "Dangerous. The foreman and crew run any command and change any file on this machine without asking.", color: "#FF6B57" },
];

export function Permissions({ settings, onChange }: Edit) {
  return (
    <div className="col gap14">
      <PermissionModes settings={settings} onChange={onChange} />
      <Sandbox settings={settings} onChange={onChange} />
    </div>
  );
}

/** The sandbox new sessions start with, and Docker's state for Docker boxes. */
function Sandbox({ settings, onChange }: Edit) {
  return (
    <section className="col gap10">
      <div className="col gap2">
        <span className="strong">Sandbox for new sessions</span>
        <span className="dim small">
          Each new session can pick its own above the message box; this is where it starts. A session keeps its sandbox once it begins. The factory picks its own with the shield on the floor.
        </span>
      </div>
      <SandboxMenu mode={settings.sandbox} provider={settings.agent} remote={false} onPick={(sandbox) => onChange({ ...settings, sandbox })} />
      <DockerBox />
    </section>
  );
}

/** Docker's state, and building the box Docker sessions run in. */
function DockerBox() {
  const { docker, recheck } = useContainerStatus();
  const [building, setBuilding] = useState<"first" | "fresh">();
  const [problem, setProblem] = useState<string>();
  const build = (fresh: boolean) => {
    setBuilding(fresh ? "fresh" : "first");
    setProblem(undefined);
    containerBuild(fresh)
      .then(recheck, (e: unknown) => setProblem(errorText(e)))
      .finally(() => setBuilding(undefined));
  };
  const state = !docker ? "Checking for Docker…" : docker.why ? docker.why : `${docker.engine} is ready and the box is built.`;
  return (
    <Row title="Docker box" desc={building ? "Building the box. The first build downloads about 1.5 GB and takes a few minutes." : state}>
      <span className="row gap6">
        <button type="button" className="icon-btn" title="Check again" aria-label="Check Docker again" disabled={Boolean(building)} onClick={recheck}>
          <Stroke d={ICON.retry} size={13} />
        </button>
        {docker?.running && (
          <button
            type="button"
            className="btn-light small-btn"
            disabled={Boolean(building)}
            onClick={() => build(docker.image)}
            title={docker.image ? "Builds it from scratch, with the newest Claude Code and Codex" : undefined}
          >
            {building ? "Building…" : docker.image ? "Rebuild" : "Build the box"}
          </button>
        )}
      </span>
      {problem && <ErrorNote className="small" text={problem} />}
    </Row>
  );
}

function PermissionModes({ settings, onChange }: Edit) {
  return (
    <fieldset className="perm-set">
      <legend className="sr-only">Permissions for the foreman and crew</legend>
      {PERMISSIONS.map((o) => {
        const on = settings.permissionMode === o.id;
        return (
          <label key={o.id} className={`perm${on ? " on" : ""}${o.id === "bypassPermissions" ? " danger" : ""}`}>
            <input type="radio" name="perm" checked={on} onChange={() => onChange({ ...settings, permissionMode: o.id })} />
            <span className="col gap2">
              <span className="strong" style={{ color: o.color }}>
                {o.name}
              </span>
              <span className="small dim2">{o.desc}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
