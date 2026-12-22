import { fileKind } from "../chat/fileKind";
import { highlightHtml } from "../chat/highlight";
import { outputTone, type DiffRow } from "./helperChat";

/** A diff in the code box: a gutter, the + or − column, and the code, which scrolls sideways and never wraps. */
export function DiffBox({ rows, path }: { rows: DiffRow[]; path: string }) {
  const lang = fileKind(path).lang;
  return (
    <div className="hs-code mono" tabIndex={0} role="region" aria-label={`Changes to ${path}`}>
      {rows.map((r) => (
        <div key={r.n} className={`hs-line ${r.sign === "+" ? "add" : "del"}`}>
          <span className="hs-no">{r.n}</span>
          <span className="hs-sign">{r.sign}</span>
          {/* highlightHtml escapes the code: only its own token spans are markup. */}
          <span className="hs-text" dangerouslySetInnerHTML={{ __html: highlightHtml(r.text, lang) || " " }} />
        </div>
      ))}
    </div>
  );
}

/** A command and the end of what it printed (the last 40 lines are all that is kept), passes green and failures red. */
export function CommandBox({ command, output, running }: { command: string; output: string[]; running: boolean }) {
  return (
    <div className="hs-code mono" tabIndex={0} role="region" aria-label="Command output">
      <div className="hs-cmd">
        <span className="hs-prompt">$</span> {command}
      </div>
      {output.map((l, i) => (
        <div key={i} className={`hs-out ${outputTone(l)}`}>
          {l}
        </div>
      ))}
      {!output.length && <div className="hs-out plain">{running ? "Running…" : "No output."}</div>}
    </div>
  );
}
