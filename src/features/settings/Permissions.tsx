import type { PermissionMode } from "../../shared/types";
import type { Edit } from "./controls";

export const PERMISSIONS: { id: PermissionMode; name: string; desc: string; color: string }[] = [
  { id: "acceptEdits", name: "Edit files, ask before anything risky", desc: "The foreman and crew change files in the project. Claude Code asks before other risky commands; Codex stays inside the project folder.", color: "#F5EFE6" },
  { id: "plan", name: "Read only", desc: "Nobody changes anything. Good for questions and plans.", color: "#F5EFE6" },
  { id: "bypassPermissions", name: "Skip all permission checks", desc: "Dangerous. The foreman and crew run any command and change any file on this machine without asking.", color: "#FF6B57" },
];

export function Permissions({ settings, onChange }: Edit) {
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
