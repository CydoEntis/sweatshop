import { memo, useEffect, useState } from "react";
import { errorText, gitFileDiff, remoteOf, type FileDiff } from "../../shared/api";
import { lineCount, parseDiff, type DiffLine } from "./diff";
import { fileKind, splitPath } from "./fileKind";
import { highlightHtml } from "./highlight";
import type { Project, Reply } from "../../shared/types";
import { ICON, Stroke } from "../../shared/ui/Icons";

type Changed = NonNullable<Reply["changed"]>;
type ChangedFile = Changed["files"][number];

/** Lines shown before "Show all": enough for a normal edit, without freezing the chat on a huge one. */
const FIRST_LINES = 400;
/** A reply's diffs show by themselves up to this many files and changed lines; past that, click a file. */
const AUTO_OPEN_FILES = 4;
const AUTO_OPEN_LINES = 600;

/** A file's badge: a small tile in its language's colour, like a file-type icon. */
export function FileIcon({ path, size = 18 }: { path: string; size?: number }) {
  const kind = fileKind(path);
  return (
    <span className="file-icon" style={{ width: size, height: size, color: kind.color, background: `color-mix(in srgb, ${kind.color} 16%, transparent)` }} aria-hidden>
      {kind.badge ? (
        <span style={{ fontSize: kind.badge.length > 2 ? size * 0.36 : size * 0.46 }}>{kind.badge}</span>
      ) : (
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
          <path d="M6 3h8l4 4v14H6zM14 3v4h4" />
        </svg>
      )}
    </span>
  );
}

/** Lines added and removed, as numbers and a five-block bar. */
export function LineCounts({ added, removed, bar = true }: { added?: number | null; removed?: number | null; bar?: boolean }) {
  if (added == null && removed == null) return <span className="line-counts dim2">binary</span>;
  const a = added ?? 0;
  const r = removed ?? 0;
  const total = a + r;
  const green = total ? Math.round((a / total) * 5) : 0;
  return (
    <span className="line-counts">
      {a > 0 && <span className="lc-add">+{a}</span>}
      {r > 0 && <span className="lc-del">−{r}</span>}
      {bar && total > 0 && (
        <span className="lc-bar" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} className={i < green ? "a" : "d"} />
          ))}
        </span>
      )}
    </span>
  );
}

/** One line of code with its gutter: old and new line numbers, then the change mark. */
const Line = memo(function Line({ line, lang }: { line: DiffLine; lang?: string }) {
  const mark = line.kind === "add" ? "+" : line.kind === "del" ? "−" : " ";
  return (
    <div className={`dl dl-${line.kind}`}>
      <span className="dl-no">{line.old ?? ""}</span>
      <span className="dl-no">{line.new ?? ""}</span>
      <span className="dl-mark">{mark}</span>
      {/* highlightHtml escapes the code: only its own token spans are markup. */}
      <span className="dl-code" dangerouslySetInnerHTML={{ __html: highlightHtml(line.text, lang) || " " }} />
    </div>
  );
});

/** A file's diff: its hunks, each under a thin line naming where in the file it is. */
function DiffBody({ diff, path }: { diff: FileDiff; path: string }) {
  const [all, setAll] = useState(false);
  if (diff.binary) return <p className="diff-note">A binary file: there's no text to compare.</p>;
  const hunks = parseDiff(diff.text);
  if (!hunks.length) return <p className="diff-note">No line changes: only the file's mode or name changed.</p>;
  const lang = fileKind(path).lang;
  const total = lineCount(hunks);
  let budget = all ? Infinity : FIRST_LINES;
  return (
    <div className="diff">
      <div className="diff-scroll mono">
        {hunks.map((h, i) => {
          if (budget <= 0) return null;
          const lines = h.lines.slice(0, budget);
          budget -= lines.length;
          return (
            <div key={i} className="hunk">
              <div className="hunk-head">
                <span>
                  Line {h.newStart || h.oldStart}
                  {h.context && <span className="hunk-ctx"> · {h.context}</span>}
                </span>
              </div>
              {lines.map((l, j) => (
                <Line key={j} line={l} lang={lang} />
              ))}
            </div>
          );
        })}
      </div>
      {!all && total > FIRST_LINES && (
        <button type="button" className="diff-more" onClick={() => setAll(true)}>
          Show all {total.toLocaleString()} lines
        </button>
      )}
      {diff.cut && <p className="diff-note">This diff is too long to show whole: it stops here.</p>}
    </div>
  );
}

type Loaded = { state: "loading" } | { state: "ok"; diff: FileDiff } | { state: "error"; text: string };

function FileRow({ file, changed, project, onDownload, startOpen }: { file: ChangedFile; changed: Changed; project: Project; onDownload: (top: string, path: string) => void; startOpen: boolean }) {
  const { dir, name } = splitPath(file.path);
  const { before, after } = changed;
  const canDiff = Boolean(before && after);
  const [open, setOpen] = useState(startOpen && canDiff);
  const [loaded, setLoaded] = useState<Loaded>();
  // Opening (by click or by itself) fetches the diff once.
  useEffect(() => {
    if (!open || loaded || !before || !after) return;
    setLoaded({ state: "loading" });
    gitFileDiff(changed.top, before, after, file.path, remoteOf(project.machine)).then(
      (diff) => setLoaded({ state: "ok", diff }),
      (e: unknown) => setLoaded({ state: "error", text: errorText(e) }),
    );
  }, [open, loaded, before, after, changed.top, file.path, project.machine]);
  const toggle = () => {
    if (canDiff) setOpen(!open);
  };
  return (
    <div className={`cf${open ? " open" : ""}`}>
      <div className="cf-row">
        <button type="button" className="cf-main" disabled={!canDiff} aria-expanded={canDiff ? open : undefined} title={canDiff ? (open ? "Hide the changes" : "Show the changes") : file.path} onClick={toggle}>
          <span className="cf-chev" style={{ visibility: canDiff ? "visible" : "hidden" }}>
            <Stroke d={ICON.chevron} size={11} width={2.6} />
          </span>
          <FileIcon path={file.path} />
          <span className={`cf-path mono ellipsis${file.gone ? " gone" : ""}`}>
            {dir && <span className="cf-dir">{dir}</span>}
            <span className="cf-name">{name}</span>
          </span>
          {file.new && <span className="cf-tag new">new</span>}
          {file.gone && <span className="cf-tag gone">deleted</span>}
          {"added" in file && <LineCounts added={file.added} removed={file.removed} />}
        </button>
        {project.machine && !file.gone && (
          <button type="button" className="cf-dl" aria-label={`Copy ${file.path} to this computer`} title={`Copy ${file.path} to this computer`} onClick={() => onDownload(changed.top, file.path)}>
            <Stroke d={ICON.down} size={12} width={2.4} />
          </button>
        )}
      </div>
      {open &&
        (loaded?.state === "ok" ? (
          <DiffBody diff={loaded.diff} path={file.path} />
        ) : loaded?.state === "error" ? (
          <p className="diff-note err">{loaded.text}</p>
        ) : (
          <div className="diff-loading" aria-label="Loading the changes">
            <span className="skel-bar" style={{ width: "62%" }} />
            <span className="skel-bar" style={{ width: "44%" }} />
            <span className="skel-bar" style={{ width: "55%" }} />
          </div>
        ))}
    </div>
  );
}

/** The files a shift changed: a card with each file's icon and line counts; click one for its diff. */
export function ChangedFiles({ changed, project, onDownload }: { changed: Changed; project: Project; onDownload: (top: string, path: string) => void }) {
  // A normal-sized change shows its diffs right in the chat; a big one lists its files to click into.
  const lines = changed.files.reduce((n, f) => n + (f.added ?? 0) + (f.removed ?? 0), 0);
  const showAll = changed.files.length <= AUTO_OPEN_FILES && lines <= AUTO_OPEN_LINES;
  return (
    <div className="changed-card">
      {changed.files.map((f) => (
        <FileRow key={f.path} file={f} changed={changed} project={project} onDownload={onDownload} startOpen={showAll && !f.gone} />
      ))}
      {changed.more && <p className="diff-note">Only the first {changed.files.length} files are listed.</p>}
    </div>
  );
}

/** Lines added and removed across every file, or nothing for replies saved before counts were kept. */
export function totals(changed: Changed): { added: number; removed: number } | undefined {
  if (!changed.files.some((f) => "added" in f)) return undefined;
  return changed.files.reduce((t, f) => ({ added: t.added + (f.added ?? 0), removed: t.removed + (f.removed ?? 0) }), { added: 0, removed: 0 });
}
