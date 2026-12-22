import { useState } from "react";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { SourceTile } from "./TicketsPage";
import type { SpotGroup, SpotItem } from "./tickets";
import type { Tickets } from "./useTickets";

const FILTER_FROM = 8;

/** What the open entry says at its right edge: its open count, or that it isn't connected. */
function openNote(item: SpotItem, tickets: Tickets): { text: string; off?: boolean } | undefined {
  if (item.id !== tickets.item?.id || !tickets.load || tickets.load.loading) return undefined;
  if (tickets.load.error) return { text: "Off", off: true };
  return { text: `${tickets.load.rows.length}${tickets.load.more ? "+" : ""}` };
}

function Row({
  item,
  tracker,
  tickets,
  action,
}: {
  item: SpotItem;
  tracker: SpotGroup["tracker"];
  tickets: Tickets;
  action?: string;
}) {
  const here = item.id === tickets.item?.id;
  const note = openNote(item, tickets);
  const picked = here && tickets.batch.length ? tickets.batch.length : undefined;
  return (
    <button
      type="button"
      className={`tks-row${here ? " on" : ""}`}
      aria-pressed={here}
      title={[item.name, item.sub].filter(Boolean).join(" · ")}
      onClick={() => tickets.pick(item.spot)}
    >
      <SourceTile source={tracker} />
      <span className="tks-name ellipsis">{item.name}</span>
      {action ? (
        <span className="tks-action">{action}</span>
      ) : (
        <>
          {picked !== undefined && (
            <span className="tks-picked" title="Picked for the batch">
              {picked}
            </span>
          )}
          {note && <span className={`tks-count${note.off ? " off" : ""}`}>{note.text}</span>}
        </>
      )}
    </button>
  );
}

function Group({ group, tickets }: { group: SpotGroup; tickets: Tickets }) {
  const [shut, setShut] = useState(false);
  const [find, setFind] = useState("");
  const n = group.items.length;
  const q = find.trim().toLowerCase();
  const items = q ? group.items.filter((i) => `${i.name} ${i.sub ?? ""}`.toLowerCase().includes(q)) : group.items;
  const here = group.items.some((i) => i.id === tickets.item?.id) || group.connect?.id === tickets.item?.id;
  return (
    <section className="tks-group" aria-label={group.title}>
      <button type="button" className="tks-head" aria-expanded={!shut} onClick={() => setShut(!shut)}>
        <span className={`tks-chev${shut ? " shut" : ""}`}>
          <Stroke d={ICON.down} size={11} width={2.6} />
        </span>
        <span className="tks-title">{group.title}</span>
        <span className={`tks-total${here ? " here" : ""}`}>{n}</span>
      </button>
      {!shut && (
        <>
          {n > FILTER_FROM && (
            <input
              className="tks-find"
              placeholder={`Find in ${group.title}`}
              aria-label={`Find in ${group.title}`}
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          )}
          {items.map((item) => (
            <Row key={item.id} item={item} tracker={group.tracker} tickets={tickets} />
          ))}
          {q && items.length === 0 && <p className="side-empty">Nothing called that.</p>}
          {group.connect && <Row item={group.connect} tracker={group.tracker} tickets={tickets} action="Connect" />}
          {group.tracker === "linear" && tickets.teamsError && (
            <p className="side-empty">Couldn't list the teams: {tickets.teamsError}</p>
          )}
          {group.tracker === "github" && n === 0 && <p className="side-empty">No repos yet. Open a project first.</p>}
        </>
      )}
    </section>
  );
}

/**
 * The Tickets section of the sidebar, tracker first: GitHub's repos, Linear's teams (or a way to
 * connect it), Plane's projects and ticket files. The list scrolls on its own, so setting up another
 * factory stays in reach below it.
 */
export function TicketsSide({ tickets, onNewFactory }: { tickets: Tickets; onNewFactory: () => void }) {
  return (
    <div className="tks">
      <div className="tks-list scrolly">
        {tickets.groups.map((g) => (
          <Group key={g.tracker} group={g} tickets={tickets} />
        ))}
      </div>
      <button type="button" className="tks-new" onClick={onNewFactory}>
        <Stroke d={ICON.plus} size={13} width={2.4} />
        New factory
      </button>
    </div>
  );
}
