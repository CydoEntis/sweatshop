import { ICON, Stroke } from "../../shared/ui/Icons";
import { SideItem, SideList } from "../../shared/ui/SideList";
import { SourceTile } from "./TicketsPage";
import { factoryTracker, SOURCE_NAMES, type Place } from "./tickets";
import type { TicketSource } from "../../shared/api";
import type { Tickets } from "./useTickets";

/** The tracker a repo in the list reads: the one picked when it's open, else its factory's, else GitHub. */
const sourceIn = (place: Place, tickets: Tickets): TicketSource =>
  (place.path === tickets.place?.path ? tickets.source : undefined) ??
  factoryTracker(place) ??
  "github";

/** What the list says under a repo: its tracker and open count, or that it can't be read. */
function placeLine(
  place: Place,
  tickets: Tickets,
): { text: string; off?: boolean } {
  const source = sourceIn(place, tickets);
  if (
    place.path !== tickets.place?.path ||
    !tickets.load ||
    tickets.load.loading
  )
    return { text: SOURCE_NAMES[source] };
  if (tickets.load.error)
    return { text: `${SOURCE_NAMES[source]} · not connected`, off: true };
  return {
    text: `${SOURCE_NAMES[source]} · ${tickets.load.rows.length}${tickets.load.more ? "+" : ""} open`,
  };
}

/** The Tickets section of the sidebar: each repo with its tracker, then a way to set up another factory. */
export function TicketsSide({
  tickets,
  onNewFactory,
}: {
  tickets: Tickets;
  onNewFactory: () => void;
}) {
  return (
    <div className="scrolly side-scroll">
      <SideList title="Repos">
        {tickets.places.map((p) => {
          const line = placeLine(p, tickets);
          const here = p.path === tickets.place?.path;
          return (
            <SideItem
              key={p.path}
              on={here}
              icon={<SourceTile source={sourceIn(p, tickets)} />}
              label={p.name}
              sub={line.text}
              subTone={line.off ? "copper" : undefined}
              count={
                here && tickets.batch.length ? tickets.batch.length : undefined
              }
              tone="amber"
              onClick={() => tickets.pick(p.path)}
            />
          );
        })}
        {tickets.places.length === 0 && (
          <p className="side-empty">No repos yet. Open a project first.</p>
        )}
      </SideList>
      <button type="button" className="side-add-row" onClick={onNewFactory}>
        <Stroke d={ICON.plus} size={13} width={2.4} />
        New factory
      </button>
    </div>
  );
}
