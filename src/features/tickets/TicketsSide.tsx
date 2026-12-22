import { useEffect, useState } from "react";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { SourceTile } from "./TicketsPage";
import { formatCount, type Badge } from "./openCounts";
import { loadShut, saveShut, toggled } from "./sideState";
import type { SpotGroup, SpotItem } from "./tickets";
import type { Tickets } from "./useTickets";

/** A place's open count: the number, a dash while it counts, or a muted dot that says why not. */
function CountBadge({ badge }: { badge: Badge }) {
  if (badge.kind === "count") return <span className="tks-count">{badge.text}</span>;
  if (badge.kind === "failed")
    return <span className="tks-count off" role="img" aria-label={badge.why} title={badge.why} />;
  return <span className="tks-count wait" title="Counting…">–</span>;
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
          {tracker !== "files" && <CountBadge badge={tickets.badge(item.spot)} />}
        </>
      )}
    </button>
  );
}

function Group({
  group,
  tickets,
  shut,
  finding,
  onToggle,
}: {
  group: SpotGroup;
  tickets: Tickets;
  shut: boolean;
  finding: string;
  onToggle: () => void;
}) {
  const here = group.items.some((i) => i.id === tickets.item?.id) || group.connect?.id === tickets.item?.id;
  const items = finding
    ? group.items.filter((i) => `${i.name} ${i.sub ?? ""}`.toLowerCase().includes(finding))
    : group.items;
  if (finding && items.length === 0) return null;
  const open = finding ? true : !shut;
  // Linear's "All open" entry already counts the whole workspace; the others add their places up.
  const counted = group.tracker === "linear" ? group.items.slice(0, 1) : group.items;
  const total = tickets.totalFor(group.tracker === "files" ? [] : counted.map((i) => i.spot));
  return (
    <section className="tks-group" aria-label={group.title}>
      <button type="button" className="tks-head" aria-expanded={open} onClick={onToggle}>
        <span className={`tks-chev${open ? "" : " shut"}`}>
          <Stroke d={ICON.down} size={11} width={2.6} />
        </span>
        <span className="tks-title">{group.title}</span>
        {group.tracker !== "files" && counted.length > 0 && (
          <span className={`tks-total${here ? " here" : ""}`} title="Open tickets here">
            {total.count === 0 && total.partial ? "–" : formatCount(total.count, total.partial)}
          </span>
        )}
      </button>
      {open && (
        <>
          {items.map((item) => (
            <Row key={item.id} item={item} tracker={group.tracker} tickets={tickets} />
          ))}
          {group.connect && <Row item={group.connect} tracker={group.tracker} tickets={tickets} action="Connect" />}
          {group.tracker === "linear" && tickets.teamsError && (
            <p className="side-empty">Couldn't list the teams: {tickets.teamsError}</p>
          )}
          {group.tracker === "github" && group.items.length === 0 && (
            <p className="side-empty">No repos yet. Open a project first.</p>
          )}
        </>
      )}
    </section>
  );
}

/**
 * The Tickets section of the sidebar, tracker first: each tracker folds, and lists its repos, teams
 * or projects with how many tickets are open in each. One box finds a place across all of them.
 * The list scrolls on its own, so setting up another factory stays in reach below it.
 */
export function TicketsSide({ tickets, onNewFactory }: { tickets: Tickets; onNewFactory: () => void }) {
  const [shut, setShut] = useState<string[]>(loadShut);
  const [find, setFind] = useState("");
  useEffect(() => saveShut(shut), [shut]);
  const finding = find.trim().toLowerCase();
  const nothing = finding && !tickets.groups.some((g) => g.items.some((i) => `${i.name} ${i.sub ?? ""}`.toLowerCase().includes(finding)));
  return (
    <div className="tks">
      <div className="tks-bar">
        <input
          className="tks-find"
          placeholder="Find in…"
          aria-label="Find a repo, team or project"
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />
        <button type="button" className="tks-recount" onClick={tickets.refreshCounts} title="Count the open tickets again" aria-label="Refresh the open counts">
          <Stroke d={ICON.retry} size={13} />
        </button>
      </div>
      <div className="tks-list scrolly">
        {tickets.groups.map((g) => (
          <Group
            key={g.tracker}
            group={g}
            tickets={tickets}
            shut={shut.includes(g.tracker)}
            finding={finding}
            onToggle={() => setShut(toggled(shut, g.tracker))}
          />
        ))}
        {nothing && <p className="side-empty">Nothing called that.</p>}
      </div>
      <button type="button" className="tks-new" onClick={onNewFactory}>
        <Stroke d={ICON.plus} size={13} width={2.4} />
        New factory
      </button>
    </div>
  );
}
