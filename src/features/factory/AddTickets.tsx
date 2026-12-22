import { useRef, useState } from "react";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { useClickAway } from "../../shared/ui/useClickAway";

/** The three ways a ticket gets onto the line. */
export type AddWay = "pick" | "ids" | "text";

const WAYS: { way: AddWay; name: string; desc: string; icon: string }[] = [
  { way: "pick", name: "Pick from the tracker", desc: "Browse its open tickets on the Tickets page", icon: ICON.ticket },
  { way: "ids", name: "Paste ids or links", desc: "#412, ENG-412, or a ticket's address", icon: ICON.copy },
  { way: "text", name: "Write a ticket", desc: "Type or paste its text: the title first, then the details", icon: ICON.pencil },
];

/** The floor's one way in for tickets: a button that offers each way of adding them. */
export function AddTickets({ hot, onAdd }: { hot?: boolean; onAdd: (way: AddWay) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useClickAway(open, box, () => setOpen(false), { escape: true });
  return (
    <span className="fx-add" ref={box}>
      <button type="button" className={hot ? "btn-hot" : "btn-cream"} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Stroke d={ICON.plus} size={13} width={2.6} />
        Add tickets
        <span className="fx-add-chev" aria-hidden>
          <Stroke d={ICON.chevron} size={9} width={3} />
        </span>
      </button>
      {open && (
        <div className="pop-menu fx-add-menu" role="menu" aria-label="Add tickets">
          {WAYS.map((w) => (
            <button
              key={w.way}
              type="button"
              role="menuitem"
              className="menu-item fx-add-item"
              onClick={() => {
                setOpen(false);
                onAdd(w.way);
              }}
            >
              <Stroke d={w.icon} size={14} width={2} />
              <span className="col minw0">
                <b>{w.name}</b>
                <span className="tiny dim ellipsis">{w.desc}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
