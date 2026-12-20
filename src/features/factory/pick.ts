import { factoryAct, factoryTicketText, type FactoryAct, type ListedTicket } from "../../shared/api";

/** Trackers Sweatshop reads itself with the person's key, so the job starts with the text. */
const READ_HERE = ["linear", "plane"];

/** What hands a listed ticket in: GitHub and file tickets by id, read by the service as
 * before; Linear and Plane with the text this window already has the key to read. */
export function handInAct(repo: string, t: ListedTicket, text?: string): FactoryAct {
  if (READ_HERE.includes(t.source) && text !== undefined) return { do: "handIn", repo, text: "", ticket: { source: t.source, key: t.key, url: t.url, title: t.title, text } };
  return { do: "handIn", repo, text: t.source === "github" ? `#${t.key}` : t.key };
}

export async function handInListed(repo: string, t: ListedTicket) {
  const text = READ_HERE.includes(t.source) ? await factoryTicketText(repo, t.key) : undefined;
  return factoryAct<{ jobs: ({ job: string } | { error: string })[] }>(handInAct(repo, t, text));
}
