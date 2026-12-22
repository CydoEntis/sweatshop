import { useMemo, useState } from "react";
import { readSave, writeSave } from "../../shared/saves";
import { CopyButton } from "../../shared/ui/ErrorNote";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { pullBanners, type PullBanner, type PullFailure } from "./pullProblems";

const HIDDEN = "sweatshop.pulls-hidden";

function hiddenKeys(): string[] {
  try {
    const keys: unknown = JSON.parse(readSave(HIDDEN) ?? "[]");
    return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

/** The reasons pull requests couldn't be listed: one dismissible banner per kind of failure. */
export function PullBanners({ failures }: { failures: PullFailure[] }) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [hidden, setHidden] = useState(hiddenKeys);
  const banners = useMemo(
    () => pullBanners(failures.filter((f) => !hidden.includes(f.key))).filter((b) => !dismissed.includes(b.id)),
    [failures, hidden, dismissed],
  );
  const hide = (keys: string[]) => {
    const next = [...hidden, ...keys];
    setHidden(next);
    writeSave(HIDDEN, JSON.stringify(next));
  };
  return (
    <>
      {banners.map((b) => (
        <Banner key={b.id} banner={b} onDismiss={() => setDismissed([...dismissed, b.id])} onHide={() => hide(b.keys)} />
      ))}
    </>
  );
}

function Banner({ banner, onDismiss, onHide }: { banner: PullBanner; onDismiss: () => void; onHide: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="error-note small pg-problem" role="alert">
      <span className="error-say">{banner.say}</span>
      {banner.hint && <span className="error-hint">{banner.hint}</span>}
      <span className="error-tools">
        <button type="button" className="error-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide details" : "Details"}
        </button>
        <CopyButton text={banner.details} label="Copy the error" />
        {banner.kind === "noRemote" && (
          <button type="button" className="error-more" onClick={onHide}>
            Hide from this list
          </button>
        )}
        <button type="button" className="icon-btn" aria-label="Dismiss" title="Dismiss until it changes" onClick={onDismiss}>
          <Stroke d={ICON.close} size={13} width={2.4} />
        </button>
      </span>
      {open && <pre className="error-raw mono">{banner.details}</pre>}
    </div>
  );
}
