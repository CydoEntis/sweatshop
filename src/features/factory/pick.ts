import { factoryAct, factoryTicketText, type FactoryAct, type ListedTicket, type TicketSource } from "../../shared/api";

/** Trackers Sweatshop reads itself with the person's key, so the job starts with the text. */
const READ_HERE = ["linear", "plane"];
/** Sources the service takes with their text already read. */
const PICKABLE = ["github", "linear", "plane"];

/** Whether the window reads the ticket before handing it in: always for keyed trackers, and for
 * any ticket from a source other than the repo's own, which the service would look up in the wrong place. */
export const readsHere = (t: ListedTicket, tracker: string) => READ_HERE.includes(t.source) || (t.source !== tracker && PICKABLE.includes(t.source));

/** What hands a listed ticket in: by id when the service reads it itself, else with the text read here. */
export function handInAct(repo: string, t: ListedTicket, text?: string): FactoryAct {
  if (PICKABLE.includes(t.source) && text !== undefined) return { do: "handIn", repo, text: "", ticket: { source: t.source, key: t.key, url: t.url, title: t.title, text } };
  return { do: "handIn", repo, text: t.source === "github" ? `#${t.key}` : t.key };
}

export async function handInListed(repo: string, tracker: string, t: ListedTicket) {
  const text = readsHere(t, tracker) ? await factoryTicketText(repo, t.key, t.source as TicketSource) : undefined;
  return factoryAct<{ jobs: ({ job: string } | { error: string })[] }>(handInAct(repo, t, text));
}
