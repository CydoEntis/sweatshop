import { factoryAct, trackerTicketText, type FactoryAct, type ListedTicket, type TicketSpot } from "../../shared/api";

/** Trackers Sweatshop reads itself with the person's key, so the job starts with the text. */
const READ_HERE = ["linear", "plane"];
/** Sources the service takes with their text already read. */
const PICKABLE = ["github", "linear", "plane"];

/** Whether a ticket listed at `from` is one of `repo`'s own: a GitHub issue number or a ticket
 * file only means the same ticket in the repo it was listed from. */
const fromRepo = (from: TicketSpot, repo: string) => (from.tracker === "github" || from.tracker === "files" ? from.repo === repo : true);

/**
 * Whether the window reads the ticket before handing it in: always for keyed trackers, and for
 * any ticket the service would look up in the wrong place: from a tracker other than the
 * factory's own, or a GitHub issue from another repo.
 */
export const readsHere = (t: ListedTicket, tracker: string, sameRepo = true) => READ_HERE.includes(t.source) || (PICKABLE.includes(t.source) && (t.source !== tracker || !sameRepo));

/** What hands a listed ticket in: by id when the service reads it itself, else with the text read here. */
export function handInAct(repo: string, t: ListedTicket, text?: string): FactoryAct {
  if (PICKABLE.includes(t.source) && text !== undefined) return { do: "handIn", repo, text: "", ticket: { source: t.source, key: t.key, url: t.url, title: t.title, text } };
  return { do: "handIn", repo, text: t.source === "github" ? `#${t.key}` : t.key };
}

/** Hands a ticket listed at `from` to the factory in `repo`, whose tickets come from `tracker`. */
export async function handInListed(repo: string, tracker: string, t: ListedTicket, from: TicketSpot) {
  const text = readsHere(t, tracker, fromRepo(from, repo)) ? await trackerTicketText(from, t.key) : undefined;
  return factoryAct<{ jobs: ({ job: string } | { error: string })[] }>(handInAct(repo, t, text));
}
