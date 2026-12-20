import { Stroke } from "../../shared/ui/Icons";
import { useDismiss } from "../../shared/ui/useClickAway";
import { DEFAULT_SIDE_VIEW, GROUP_BYS, SORT_BYS, type SideView } from "./sideView";

const TICK = "M5 12.5l4.5 4.5L19 7";
const SLIDERS = "M4 7h10M18 7h2M4 17h4M12 17h8M14 4.5v5M8 14.5v5";

/** How the project list is grouped and sorted: a plain menu of choices, ticked when picked. */
export function ViewMenu({ view, open, onOpen, onView }: { view: SideView; open: boolean; onOpen: (open: boolean) => void; onView: (view: SideView) => void }) {
  const box = useDismiss<HTMLSpanElement>(open, () => onOpen(false));
  const changed = view.group !== DEFAULT_SIDE_VIEW.group || view.sort !== DEFAULT_SIDE_VIEW.sort || view.showMachine;
  return (
    <span className="view-wrap" ref={box}>
      <button type="button" className={`side-icon${open || changed ? " on" : ""}`} aria-label="Group and sort" aria-haspopup="menu" aria-expanded={open} title="Group and sort" onClick={() => onOpen(!open)}>
        <Stroke d={SLIDERS} size={14} width={2.2} />
      </button>
      {open && (
        <div className="pop-menu view-menu" role="menu" aria-label="Group and sort">
          <span className="menu-label">Group by</span>
          {GROUP_BYS.map((g) => (
            <Choice key={`g-${g.id}`} label={g.name} on={view.group === g.id} onPick={() => onView({ ...view, group: g.id })} />
          ))}
          <span className="menu-gap" role="separator" />
          <span className="menu-label">Sort by</span>
          {SORT_BYS.map((o) => (
            <Choice key={`s-${o.id}`} label={o.name} on={view.sort === o.id} onPick={() => onView({ ...view, sort: o.id })} />
          ))}
          <span className="menu-gap" role="separator" />
          <Choice label="Show the machine on every card" on={view.showMachine} role="menuitemcheckbox" onPick={() => onView({ ...view, showMachine: !view.showMachine })} />
        </div>
      )}
    </span>
  );
}

function Choice({ label, on, role = "menuitemradio", onPick }: { label: string; on: boolean; role?: "menuitemradio" | "menuitemcheckbox"; onPick: () => void }) {
  return (
    <button type="button" role={role} aria-checked={on} className="menu-item view-item" onClick={onPick}>
      <span className="grow">{label}</span>
      {on && <Stroke d={TICK} size={13} width={2.6} />}
    </button>
  );
}
