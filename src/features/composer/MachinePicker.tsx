import { useState } from "react";
import type { Machine } from "../../shared/types";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { fuzzy } from "./folders";

/** Which computer to look on: the one picked, opening a searchable list of all of them. */
export function MachinePicker({ machines, picked, onPick, onAdd }: { machines: Machine[]; picked?: Machine; onPick: (machine?: Machine) => void; onAdd: () => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const found = fuzzy(machines, q, (m) => `${m.name} ${m.host}`);
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const pick = (machine?: Machine) => {
    close();
    onPick(machine);
  };

  return (
    <div
      className="pick-machine"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        close();
      }}
    >
      <button type="button" className="menu-item pick-machine-btn" aria-expanded={open} aria-label={`Computer: ${picked?.name ?? "This computer"}`} onClick={() => (open ? close() : setOpen(true))}>
        <Stroke d={picked ? ICON.server : ICON.folder} size={14} />
        <span className="strong ellipsis">{picked?.name ?? "This computer"}</span>
        {picked && <span className="dim small ellipsis">{picked.host}</span>}
        <span className="grow" />
        <Stroke d={ICON.down} size={11} width={2.6} />
      </button>
      {open && (
        <>
          <div className="pick-search">
            <Stroke d={ICON.search} size={14} />
            <input
              autoFocus
              aria-label="Search machines"
              placeholder="Search machines"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (found[0]) pick(found[0]);
              }}
            />
          </div>
          <div className="pick-machine-list scrolly">
            {!q && (
              <button type="button" className={`menu-item pick-row${picked ? "" : " on"}`} onClick={() => pick()}>
                <Stroke d={ICON.folder} size={14} />
                <span className="small">This computer</span>
              </button>
            )}
            {found.map((m) => (
              <button key={m.id} type="button" className={`menu-item pick-row${picked?.id === m.id ? " on" : ""}`} onClick={() => pick(m)}>
                <Stroke d={ICON.server} size={14} />
                <span className="small ellipsis">{m.name}</span>
                <span className="dim tiny ellipsis">{m.host}</span>
              </button>
            ))}
            {q && !found.length && <span className="dim small pad">No machine matches.</span>}
            <button type="button" className="menu-item pick-row" onClick={onAdd}>
              + Add a machine
            </button>
          </div>
        </>
      )}
    </div>
  );
}
