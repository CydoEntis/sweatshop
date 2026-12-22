import { DiffBox } from "./HelperCode";
import { FilePath } from "./HelperMessages";
import type { FileChange } from "./helperChat";

/** Every file the helper changed, one block each, with its edits as one diff. */
export function HelperChanges({ files }: { files: FileChange[] }) {
  if (!files.length) return <span className="hs-muted">No files changed yet.</span>;
  return (
    <>
      {files.map((f) => (
        <section key={f.path} className="hs-file" aria-label={f.path}>
          <div className="hs-file-head">
            <FilePath path={f.path} />
            <span className="grow" />
            <span className="hs-counts mono">
              <span className="good">+{f.added}</span>
              <span className="bad">−{f.removed}</span>
            </span>
          </div>
          <DiffBox rows={f.diff} path={f.path} />
        </section>
      ))}
    </>
  );
}
