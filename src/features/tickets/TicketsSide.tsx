import { ICON, Stroke } from "../../shared/ui/Icons";
import { SideItem, SideList } from "../../shared/ui/SideList";
import { SourceTile } from "./TicketsPage";
import type { SpotItem } from "./tickets";
import type { Tickets } from "./useTickets";

/** What the list says under an entry: its own line, or for the open one, its open count. */
function itemLine(
  item: SpotItem,
  tickets: Tickets,
): { text?: string; off?: boolean } {
  if (item.id !== tickets.item?.id || !tickets.load || tickets.load.loading)
    return { text: item.sub };
  if (tickets.load.error) return { text: "Not connected", off: true };
  const n = `${tickets.load.rows.length}${tickets.load.more ? "+" : ""} open`;
  return { text: item.sub ? `${item.sub} · ${n}` : n };
}

/**
 * The Tickets section of the sidebar, tracker first: GitHub's repos, Linear's teams (or a way to
 * connect it), Plane's projects and ticket files, then a way to set up another factory.
 */
export function TicketsSide({
  tickets,
  onNewFactory,
}: {
  tickets: Tickets;
  onNewFactory: () => void;
}) {
  return (
    <div className="scrolly side-scroll">
      {tickets.groups.map((g) => (
        <SideList key={g.tracker} title={g.title}>
          {g.items.map((item) => {
            const line = itemLine(item, tickets);
            const here = item.id === tickets.item?.id;
            return (
              <SideItem
                key={item.id}
                on={here}
                icon={<SourceTile source={g.tracker} />}
                label={item.name}
                sub={line.text}
                subTone={line.off ? "copper" : undefined}
                count={here && tickets.batch.length ? tickets.batch.length : undefined}
                tone="amber"
                onClick={() => tickets.pick(item.spot)}
              />
            );
          })}
          {g.connect && (
            <SideItem
              on={g.connect.id === tickets.item?.id}
              icon={<SourceTile source={g.tracker} />}
              label={g.connect.name}
              sub={g.connect.sub}
              action="Connect"
              onClick={() => g.connect && tickets.pick(g.connect.spot)}
            />
          )}
          {g.tracker === "linear" && tickets.teamsError && (
            <p className="side-empty">Couldn't list the teams: {tickets.teamsError}</p>
          )}
          {g.tracker === "github" && g.items.length === 0 && (
            <p className="side-empty">No repos yet. Open a project first.</p>
          )}
        </SideList>
      ))}
      <button type="button" className="side-add-row" onClick={onNewFactory}>
        <Stroke d={ICON.plus} size={13} width={2.4} />
        New factory
      </button>
    </div>
  );
}
