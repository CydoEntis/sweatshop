import { useMemo, useState } from "react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { openShare, saveCard } from "../../shared/api";
import { reportError } from "../../shared/problems";
import { loadBoard, saveBoard, type Stats } from "../../shared/storage";
import { MARK } from "../../shared/ui/Brand";
import { ErrorNote } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { achievement, type Progress } from "./achievements";
import { addFriend, bragOf, decodeBrag, encodeBrag, ranked, removeFriend, type Board } from "./brag";
import { TIER_COLOR } from "./Medal";
import { bragText, drawBragCard, SHARE_SITES } from "./share";

const NOTE_MS = 1600;
const fmt = (n: number) => n.toLocaleString("en-US");
const dateOf = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Your standing as a code and a card, and a board of friends' codes. All on this computer. */
export function FriendsBoard({ progress, stats }: { progress: Progress; stats: Stats }) {
  const [board, setBoard] = useState<Board>(loadBoard);
  const [name, setName] = useState(board.me);
  const [paste, setPaste] = useState("");
  const [problem, setProblem] = useState<string>();
  const [note, setNote] = useState<string>();
  const me = useMemo(() => bragOf(board.me, progress, stats), [board.me, progress, stats]);
  const code = encodeBrag(me);
  const text = bragText(me, code);

  const change = (next: Board) => {
    setBoard(next);
    saveBoard(next);
  };
  const say = (words: string) => {
    setNote(words);
    window.setTimeout(() => setNote(undefined), NOTE_MS);
  };
  const attempt = (job: () => Promise<string | undefined>) => () =>
    void job().then(
      (words) => words && say(words),
      (e: unknown) => reportError("Couldn't share your standing", e),
    );
  const card = () => drawBragCard(me, MARK, TIER_COLOR);
  const copyCode = attempt(async () => {
    await navigator.clipboard.writeText(code);
    return "Code copied. Send it to a friend.";
  });
  const copyCard = attempt(async () => {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": await card() })]);
    return "Card copied. Paste it into a post.";
  });
  const saveTheCard = attempt(async () => {
    const path = await saveDialog({ title: "Save your report card", defaultPath: "sweatshop-report-card.png", filters: [{ name: "PNG picture", extensions: ["png"] }] });
    if (!path) return undefined;
    await saveCard(new Uint8Array(await (await card()).arrayBuffer()), path);
    return "Saved.";
  });
  const add = () => {
    const found = decodeBrag(paste);
    if (typeof found === "string") return setProblem(found);
    setProblem(undefined);
    setPaste("");
    change(addFriend(board, found));
  };

  return (
    <div className="col gap18 board">
      <section className="board-me">
        <label className="col gap4 grow">
          <span className="tiny dim">Your name on the board</span>
          <input className="field" maxLength={24} placeholder="A boss" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== board.me && change({ ...board, me: name })} />
        </label>
        <span className="row gap6 wrap">
          <button type="button" className="btn-cream small-btn" onClick={copyCode}>
            <Stroke d={ICON.copy} size={13} /> Copy my code
          </button>
          <button type="button" className="btn-light small-btn" onClick={copyCard}>
            Copy report card
          </button>
          <button type="button" className="btn-light small-btn" onClick={saveTheCard}>
            Save card…
          </button>
          {SHARE_SITES.map((site) => (
            <button
              key={site.id}
              type="button"
              className="btn-quiet small-btn"
              onClick={attempt(async () => (await openShare(site.url(text, `${me.rank} in Sweatshop`)), `Opened ${site.name}. Paste the card in too.`))}
            >
              Post on {site.name}
            </button>
          ))}
        </span>
        {note && <span className="small board-note">{note}</span>}
      </section>

      <form
        className="row gap6"
        onSubmit={(e) => {
          e.preventDefault();
          if (paste.trim()) add();
        }}
      >
        <input className="field mono grow" aria-label="A friend's code" placeholder="Paste a friend's SWEAT- code" value={paste} onChange={(e) => setPaste(e.target.value)} />
        <button type="submit" className="btn-light small-btn" disabled={!paste.trim()}>
          Add
        </button>
      </form>
      {problem && <ErrorNote className="small" text={problem} />}

      <table className="board-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Boss</th>
            <th>Rank</th>
            <th className="num">Score</th>
            <th className="num">Achievements</th>
            <th className="num">Best streak</th>
            <th>Hardest</th>
            <th aria-label="Remove" />
          </tr>
        </thead>
        <tbody>
          {ranked(me, board.friends).map(({ b, you }, i) => {
            const hardest = b.best[0] ? achievement(b.best[0]) : undefined;
            return (
              <tr key={`${b.name}-${you}`} className={you ? "you" : ""}>
                <td className="mono">{i + 1}</td>
                <td className="strong">
                  {b.name}
                  {you ? <span className="tiny dim"> (you)</span> : <span className="tiny faint"> · {dateOf(b.at)}</span>}
                </td>
                <td>{b.rank}</td>
                <td className="num mono">{fmt(b.score)}</td>
                <td className="num mono">{b.got}</td>
                <td className="num mono">{b.bestStreak}</td>
                <td style={{ color: hardest ? TIER_COLOR[hardest.tier] : undefined }}>{hardest?.name ?? "—"}</td>
                <td>
                  {!you && (
                    <button type="button" className="icon-btn" aria-label={`Remove ${b.name}`} title="Remove" onClick={() => change(removeFriend(board, b.name))}>
                      <Stroke d={ICON.close} size={12} />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="tiny faint">Codes aren't checked by anyone, so the board is for fun. Paste a friend's newer code to update them. {board.friends.length === 0 && "Ask a friend for theirs."}</p>
    </div>
  );
}
