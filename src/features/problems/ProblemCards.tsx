import { dismissProblem, problemText, useProblems } from "../../shared/problems";
import { CopyButton, ErrorBody } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";

/** Errors stay until dismissed, unlike passing notes: the boss may need to read or copy them. */
export function ProblemCards() {
  const problems = useProblems();
  return problems.map((p) => (
    <div key={p.id} className="alert problem msgin" role="alert">
      <span className="alert-dot" aria-hidden />
      <span className="alert-main">
        <span className="row gap6 minw0">
          <span className="strong problem-title">{p.title}</span>
          {p.count > 1 && <span className="problem-count">×{p.count}</span>}
        </span>
        {p.detail && <ErrorBody text={p.detail} copy={false} />}
      </span>
      <span className="col gap4">
        <button type="button" className="error-copy" aria-label="Dismiss" title="Dismiss" onClick={() => dismissProblem(p.id)}>
          <Stroke d={ICON.close} size={13} />
        </button>
        <CopyButton text={problemText(p)} label="Copy the error" />
      </span>
    </div>
  ));
}
