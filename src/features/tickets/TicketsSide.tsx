import { SideItem, SideList } from "../../shared/ui/SideList";
import { SourceTile } from "./TicketsPage";
import { SOURCE_NAMES, VIEWS, viewCounts, type Filters } from "./tickets";
import type { Tickets } from "./useTickets";

/** The Tickets section of the sidebar: the views, and each tracker with its count or a way to connect it. */
export function TicketsSide({ tickets, filters, onFilters, onConnect }: { tickets: Tickets; filters: Filters; onFilters: (f: Filters) => void; onConnect: () => void }) {
  const counts = viewCounts(tickets.rows, tickets.line, tickets.mine);
  const missing = (["linear", "plane"] as const).filter((s) => !tickets.sources.includes(s));
  return (
    <div className="scrolly side-scroll">
      <SideList title="Views">
        {VIEWS.map((v) => (
          <SideItem key={v.id} on={filters.view === v.id} label={v.name} count={counts[v.id]} onClick={() => onFilters({ ...filters, view: v.id })} />
        ))}
      </SideList>
      <SideList title="Sources">
        {tickets.sources.map((s) => {
          const l = tickets.loaded[s];
          return (
            <SideItem
              key={s}
              icon={<SourceTile source={s} />}
              label={SOURCE_NAMES[s]}
              count={l?.error ? undefined : l?.rows.length}
              action={l?.error ? "Connect" : undefined}
              onClick={l?.error ? onConnect : () => onFilters({ ...filters, search: "" })}
            />
          );
        })}
        {missing.map((s) => (
          <SideItem key={s} icon={<SourceTile source={s} />} label={SOURCE_NAMES[s]} action="Connect" onClick={onConnect} />
        ))}
      </SideList>
    </div>
  );
}
