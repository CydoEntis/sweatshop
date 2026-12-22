import { useEffect, useState } from "react";
import { errorText, factoryParse, type HandedIn, type ParsedTicket, type RepoView } from "../../shared/api";
import { folderColor } from "../../shared/format";
import { Modal } from "../../shared/ui/Dialogs";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { Select } from "../../shared/ui/Select";

/** How long the box waits after the last key before reading what's in it. */
const PARSE_AFTER_MS = 250;

const SOURCE_NAME: Record<string, string> = { github: "GitHub", linear: "Linear", plane: "Plane", files: "File" };

/** Ticket ids or links in, worked in the order they're pasted. Or one ticket's whole text, when `start` is "text". */
export function HandIn({ repos, repo, start = "ids", onRepo, onHandIn, onClose }: { repos: RepoView[]; repo: string; start?: "ids" | "text"; onRepo: (path: string) => void; onHandIn: (text: string, pasted: boolean) => Promise<HandedIn | undefined>; onClose: () => void }) {
  const [text, setText] = useState("");
  const [pasted, setPasted] = useState(start === "text");
  const [parsed, setParsed] = useState<ParsedTicket[]>([]);
  const [problem, setProblem] = useState<string>();
  const [taken, setTaken] = useState<string[]>();
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (pasted || !text.trim()) return setParsed([]);
    const timer = setTimeout(() => {
      factoryParse(repo, text)
        .then((p) => {
          setParsed(p);
          setProblem(undefined);
        })
        .catch((e: unknown) => setProblem(errorText(e)));
    }, PARSE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [pasted, repo, text]);
  const good = parsed.filter((p) => p.key && !p.onLine);
  const ready = pasted ? text.trim().length > 0 : good.length > 0;
  const go = async () => {
    setSending(true);
    const answer = await onHandIn(pasted ? text : good.map((p) => p.text).join(" "), pasted);
    setSending(false);
    if (!answer) return;
    const errors = answer.jobs.flatMap((j) => ("error" in j ? [j.error] : []));
    if (errors.length) setProblem(errors.join(" · "));
    setTaken(pasted ? ["the pasted ticket"] : good.map((p) => p.key ?? p.text));
    setText("");
  };
  const tracker = repos.find((r) => r.settings.path === repo)?.config?.tracker;
  return (
    <Modal label={pasted ? "Write a ticket" : "Add tickets"} width={620} onClose={onClose}>
      <div className="row-between">
        <h2 className="modal-title disp it">{pasted ? "Write a ticket" : "Add tickets"}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Stroke d={ICON.close} size={16} width={2.2} />
        </button>
      </div>
      <p className="modal-text">
        {pasted
          ? "Type or paste one ticket's whole text: its title on the first line, then the details. Intake reads it like any other ticket."
          : `Paste ticket ids or links, one or many. They're worked in the order you paste them. ${tracker === "linear" || tracker === "plane" ? "The agent reads each ticket itself." : ""}`}
      </p>
      <textarea
        data-autofocus
        className={`field fx-handin-box${pasted ? " tall" : ""}`}
        placeholder={pasted ? "Fix the export timeout\n\nCSV export times out over 10k rows…" : tracker === "github" ? "#412 #415 https://github.com/…/issues/470" : "ENG-412 ENG-415 https://linear.app/…/issue/ENG-470"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && ready) void go();
        }}
      />
      {!pasted && parsed.length > 0 && (
        <ol className="fx-parsed">
          {parsed.map((p, i) => (
            <li key={`${p.text}-${i}`} className={p.problem ? "bad" : p.onLine ? "dim" : ""}>
              <span className="mono faint">{i + 1}</span>
              <span className="mono strong">{p.key ?? p.text}</span>
              <span className="grow tiny dim">{p.problem ?? (p.onLine ? "Already on the line" : SOURCE_NAME[p.source ?? ""])}</span>
            </li>
          ))}
        </ol>
      )}
      {taken && <p className="small good">Taken in: {taken.map((t, i) => `${i + 1}. ${t}`).join(", ")}</p>}
      {problem && <p className="small bad">{problem}</p>}
      <div className="row gap10">
        <span className="tiny strong dim">INTO</span>
        <Select
          label="Repo"
          value={repo}
          options={repos.map((r) => ({ value: r.settings.path, name: r.name, extra: <i className="fx-dot" style={{ background: folderColor(r.name) }} /> }))}
          onChange={onRepo}
        />
        <span className="grow" />
        <button type="button" className="btn-cream" disabled={!ready || sending} onClick={() => void go()}>
          <Stroke d={ICON.send} size={13} width={2.4} />
          {pasted ? "Add it to the line" : `Add ${good.length || ""} to the line`.replace("  ", " ")}
        </button>
      </div>
      <button type="button" className="fx-link" onClick={() => setPasted(!pasted)}>
        {pasted ? "Paste ticket ids or links instead" : "The agent can't read a ticket? Paste its full text instead"}
      </button>
    </Modal>
  );
}
