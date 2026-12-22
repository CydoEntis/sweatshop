import { useEffect, useState } from "react";
import { errorText, factoryLine, type Line } from "../../shared/api";
import { LANES, type LaneId } from "./line";
import { LINE, whoWorks, type TileKey } from "./lineEdit";

/** The two bins after the stations: no agent works them, so they have nothing to edit. */
const BINS = LANES.filter((l) => l.id === "needs-human" || l.id === "done");

/** Who works each station of one repo's line, read from its `.factory` files. */
function useLine(repo: string) {
  const [line, setLine] = useState<{ repo: string; line: Line } | { repo: string; problem: string }>();
  useEffect(() => {
    let live = true;
    factoryLine(repo)
      .then((v) => live && setLine({ repo, line: v.line }))
      .catch((e: unknown) => live && setLine({ repo, problem: errorText(e) }));
    return () => {
      live = false;
    };
  }, [repo]);
  return line?.repo === repo ? line : undefined;
}

/**
 * The line, always on the floor whether or not anything is on it: the five stations in order with
 * who works each and a way to change it, then Waiting on you and Shipped. It's how the boss sees
 * what the factory does to a ticket, and the way into editing it.
 */
export function LineStrip({ repo, repoName, counts, onEdit, onExplain }: { repo: string; repoName?: string; counts: (lane: LaneId) => number; onEdit: (station: TileKey) => void; onExplain: () => void }) {
  const read = useLine(repo);
  const who = (key: TileKey) => (!read ? "Reading…" : "problem" in read ? "Can't read the line" : whoWorks(read.line, key));
  return (
    <section className="fx-strip" aria-label="The line">
      <header className="fx-strip-head">
        <span className="tiny strong dim">THE LINE{repoName && <span className="mono"> · {repoName}</span>}</span>
        <span className="tiny faint">Each ticket goes left to right. Edit a station to change who works it.</span>
        <span className="grow" />
        <button type="button" className="fx-link tiny" onClick={onExplain}>
          How it works
        </button>
      </header>
      <ol className="fx-strip-row">
        {LINE.map((t) => {
          const n = counts(t.key);
          return (
            <li key={t.key} className="fx-st">
              <button type="button" className="fx-st-btn" title={`${t.does}\nWorked by: ${who(t.key)}`} aria-label={`Edit ${t.name}: worked by ${who(t.key)}`} onClick={() => onEdit(t.key)}>
                <span className="fx-st-top">
                  <span className="mono faint">0{t.n}</span>
                  <b className="ellipsis">{t.name}</b>
                  {n > 0 && <span className="fx-lane-count">{n}</span>}
                </span>
                <span className="fx-st-who tiny ellipsis">{who(t.key)}</span>
                <span className="fx-st-edit tiny">Edit</span>
              </button>
            </li>
          );
        })}
        {BINS.map((b) => {
          const n = counts(b.id);
          return (
            <li key={b.id} className={`fx-st bin ${b.id}${n ? " full" : ""}`} title={b.does}>
              <span className="fx-st-top">
                <span className="mono faint">{b.n}</span>
                <b className="ellipsis">{b.name}</b>
                {n > 0 && <span className="fx-lane-count">{n}</span>}
              </span>
              <span className="fx-st-who tiny ellipsis">{b.id === "done" ? "PRs ready for you to merge" : "Plans to OK, questions, stuck jobs"}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
