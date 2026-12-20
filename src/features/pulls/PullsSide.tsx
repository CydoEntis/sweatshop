import { ICON, Stroke } from "../../shared/ui/Icons";
import { SideItem, SideList } from "../../shared/ui/SideList";
import { checkState, inScope, type PullRow } from "./pulls";
import type { Pulls } from "./usePulls";

/** Red when any of them fails its checks. */
const toneOf = (rows: PullRow[]) => (rows.some((r) => checkState(r.pull.checks) === "fail") ? "red" : undefined);

/** The Pull requests section of the sidebar: every project, the factory's, or one repo's. */
export function PullsSide({ pulls }: { pulls: Pulls }) {
  const open = pulls.rows.filter((r) => r.pull.state === "open");
  const repos = [...new Set(pulls.rows.map((r) => r.page.repo))].sort();
  const scope = pulls.scope;
  const factory = inScope(open, { kind: "factory" });
  return (
    <div className="scrolly side-scroll">
      <SideList title="Show">
        <SideItem icon={<Stroke d={ICON.lines} size={13} />} on={scope.kind === "all"} label="All projects" count={open.length} tone={toneOf(open)} onClick={() => pulls.setScope({ kind: "all" })} />
        <SideItem
          icon={<Stroke d={ICON.factory} size={13} />}
          on={scope.kind === "factory"}
          label="Factory"
          count={factory.length}
          tone={toneOf(factory)}
          onClick={() => pulls.setScope({ kind: "factory" })}
        />
      </SideList>
      <SideList title="Projects">
        {repos.length === 0 && <p className="side-empty">{pulls.loading ? "Looking…" : "No GitHub projects open."}</p>}
        {repos.map((repo) => {
          const mine = inScope(open, { kind: "repo", repo });
          const name = repo.split("/")[1] ?? repo;
          return (
            <SideItem
              key={repo}
              icon={<Stroke d={ICON.folder} size={13} />}
              on={scope.kind === "repo" && scope.repo === repo}
              label={name}
              sub={repo}
              count={mine.length}
              tone={toneOf(mine)}
              onClick={() => pulls.setScope({ kind: "repo", repo })}
            />
          );
        })}
      </SideList>
    </div>
  );
}
