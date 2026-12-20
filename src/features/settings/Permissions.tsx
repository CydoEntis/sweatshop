import type { PermissionMode } from "../../shared/types";
import { useSandboxSupport } from "../sandbox/useSandboxSupport";
import { Row, Switch, type Edit } from "./controls";

export const PERMISSIONS: { id: PermissionMode; name: string; desc: string; color: string }[] = [
  {
    id: "acceptEdits",
    name: "Edit files, ask before anything risky",
    desc: "The foreman and crew change files in the project. Claude Code asks before other risky commands; Codex stays inside the project folder.",
    color: "#F5EFE6",
  },
  { id: "plan", name: "Read only", desc: "Nobody changes anything. Good for questions and plans.", color: "#F5EFE6" },
  { id: "bypassPermissions", name: "Skip all permission checks", desc: "Dangerous. The foreman and crew run any command and change any file on this machine without asking.", color: "#FF6B57" },
];

export function Permissions({ settings, onChange }: Edit) {
  return (
    <div className="col gap14">
      <PermissionModes settings={settings} onChange={onChange} />
      <Sandbox settings={settings} onChange={onChange} />
    </div>
  );
}

function Sandbox({ settings, onChange }: Edit) {
  const support = useSandboxSupport();
  const off = support && !support.available;
  const desc = off
    ? `Not available here: ${support.why ?? "this computer has no sandbox"}.`
    : "Claude Code runs the foreman's commands in its sandbox on this computer: they can write only in the project and the temporary folder, and reach only GitHub and the package registries. Its own file edits still follow the permission above. Codex always uses its own sandbox unless full access is on. The factory has its own switch, the shield on the floor.";
  return (
    <Row title="Sandbox chat commands" desc={desc}>
      <Switch on={settings.sandbox && !off} disabled={!support || off} label="Sandbox chat commands" onChange={() => onChange({ ...settings, sandbox: !settings.sandbox })} />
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
