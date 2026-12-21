import type { FloorView } from "../../shared/api";
import { folderColor } from "../../shared/format";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { NewButton, SideHead } from "../projects/SideBits";
import { repoLine } from "./line";

/** The sidebar's Factory tab: each repo with a line, and the way to set one up. */
export function FactoryTab({ view, showing, repo, onOpen, onSetup }: { view: FloorView | undefined; showing: boolean; repo: string; onOpen: (repo: string) => void; onSetup: () => void }) {
  const repos = view?.repos ?? [];
  const active = view?.active ?? [];
  return (
    <>
      <SideHead title="Factories" count={repos.length}>
        <NewButton label="New factory" title="Set up a factory on a repo" onClick={onSetup}>
          New
        </NewButton>
      </SideHead>
      <div className="scrolly side-scroll">
        {repos.length === 0 ? (
          <button type="button" className="fx-invite" onClick={onSetup}>
            <Stroke d={ICON.factory} size={18} width={1.8} />
            <span className="col gap2">
              <strong>Tickets in, PRs out</strong>
              <span className="tiny dim">Set up a factory</span>
            </span>
          </button>
        ) : (
          <>
            <button type="button" className={`fx-side-repo${showing && !repo ? " on" : ""}`} onClick={() => onOpen("")}>
              <Stroke d={ICON.factory} size={14} width={2} />
              <span className="grow strong">The whole floor</span>
            </button>
            {repos.map((r) => {
              const { running, waiting } = repoLine(r, active);
              return (
                <button key={r.settings.path} type="button" className={`fx-side-repo${showing && repo === r.settings.path ? " on" : ""}`} title={r.problem ?? r.settings.path} onClick={() => onOpen(r.settings.path)}>
                  <i className="fx-dot" style={{ background: folderColor(r.name) }} />
                  <span className="col grow minw0">
                    <span className="mono ellipsis">{r.name}</span>
                    <span className="tiny dim">
                      {r.problem ? "Can't read its settings" : `${running} running · ${waiting} waiting`}
                    </span>
                  </span>
                  {waiting > 0 && <span className="fx-copper-dot" aria-label={`${waiting} waiting on you`} />}
                </button>
              );
            })}
          </>
        )}
      </div>
    </>
  );
}
