import { useState } from "react";
import { worktreePreview } from "../../shared/format";
import type { BranchPlan, Project } from "../../shared/types";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Switch } from "../settings/controls";
import { fuzzy } from "./folders";

/** The branch name a new branch starts with, and a worktree turned on from the current branch gets. */
const NEW_BRANCH = "sweat/new-work";

export const inWorktree = (plan: BranchPlan) => plan.worktree && plan.mode !== "stay";

/**
 * One search box over one list: the current branch first, then the rest. Only the list scrolls; the new branch row and
 * the switches stay put under it.
 */
export function BranchMenu({ project, current, onBranch }: { project: Project; current: string; onBranch: (plan: BranchPlan) => void }) {
  const plan = project.branch;
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const branches = [current, ...project.branches.filter((b) => b !== current)];
  const found = fuzzy(branches, typed.toLowerCase(), (b) => b);
  const picked = plan.mode === "stay" ? current : plan.mode === "existing" ? plan.branch : undefined;

  const pick = (b: string) => onBranch(b === current ? { ...plan, mode: "stay", branch: "", worktree: false } : { ...plan, mode: "existing", branch: b });
  const create = () => onBranch({ ...plan, mode: "new", branch: typed && !branches.includes(typed) ? typed : NEW_BRANCH });

  return (
    <div className="branch-menu">
      <label className="pick-search">
        <Stroke d={ICON.branch} size={13} />
        <input
          className="mono"
          aria-label="Find a branch"
          placeholder="Find a branch"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (found[0]) pick(found[0]);
            else create();
          }}
        />
      </label>
      <div className="branch-list scrolly" role="listbox" aria-label="Branches">
        {found.map((b) => (
          <button key={b} type="button" role="option" aria-selected={picked === b} title={b} className={`menu-item mono small${picked === b ? " on" : ""}`} onClick={() => pick(b)}>
            <span className="ellipsis grow">{b}</span>
            {b === current && <span className="tag">current</span>}
          </button>
        ))}
        {!found.length && <span className="hint">No branch matches.</span>}
      </div>
      <button type="button" className={`menu-item small branch-new${plan.mode === "new" ? " on" : ""}`} onClick={create}>
        <span className="ellipsis">+ New branch{typed && !branches.includes(typed) ? ` "${typed}"` : ""}</span>
      </button>
      {plan.mode === "new" && (
        <input className="mono field" aria-label="New branch name" placeholder={NEW_BRANCH} value={plan.branch} onChange={(e) => onBranch({ ...plan, branch: e.target.value })} />
      )}
      {plan.mode === "existing" && (
        <span className="opt-inline-switch">
          <span className="grow">Pull the latest first</span>
          <Switch on={plan.pull} label="Pull the latest first" onChange={() => onBranch({ ...plan, pull: !plan.pull })} />
        </span>
      )}
      <div className={`opt-switch${inWorktree(plan) ? " on" : ""}`}>
        <span className="col gap2 grow minw0">
          <span className="strong">Separate worktree</span>
          {/* A worktree needs its own branch: switching it on from the current one starts a new one. */}
          <span className="mono dim2 tiny ellipsis" title={worktreePreview(project.root, plan.branch || NEW_BRANCH)}>
            {worktreePreview(project.root, plan.mode === "stay" ? NEW_BRANCH : plan.branch || "branch")}
          </span>
        </span>
        <Switch
          on={inWorktree(plan)}
          label="Separate worktree"
          onChange={() => onBranch(plan.mode === "stay" ? { ...plan, mode: "new", branch: NEW_BRANCH, worktree: true } : { ...plan, worktree: !plan.worktree })}
        />
      </div>
    </div>
  );
}
