import { useState } from "react";
import { compactNumber } from "../../shared/format";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { compactNote, meterTip, type Meter } from "./context";

const COMPACT_ICON = "M4 8h16M4 16h16M12 4v4M12 20v-4M9 6l3 2 3-2M9 18l3-2 3 2";
const RING = 2 * Math.PI * 7;

/** How full the chat's context is: a small ring and a percent, coloured calm, amber, then red. */
export function ContextMeter({ meter, open, onToggle }: { meter: Meter; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`ctx-meter ${meter.heat}`} data-menu aria-expanded={open} title={meterTip(meter)} aria-label={meterTip(meter)} onClick={onToggle}>
      <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden>
        <circle cx="9" cy="9" r="7" className="ctx-track" />
        <circle cx="9" cy="9" r="7" className="ctx-fill" strokeDasharray={RING} strokeDashoffset={RING * (1 - meter.percent / 100)} transform="rotate(-90 9 9)" />
      </svg>
      {meter.percent}%
    </button>
  );
}

type Props = {
  meter: Meter;
  /** Codex can't compact in place, so its "Compact now" starts fresh with a recap. */
  inPlace: boolean;
  busy: boolean;
  onCompact: (focus: string) => void;
  onFresh: () => void;
  onClear: () => void;
  onClose: () => void;
};

/** What the meter opens: compact, compact with a note, or start over from a recap, each in a line. */
export function ContextPopover({ meter, inPlace, busy, onCompact, onFresh, onClear, onClose }: Props) {
  const [focusing, setFocusing] = useState(false);
  const [focus, setFocus] = useState("");
  const run = (go: () => void) => {
    go();
    onClose();
  };
  return (
    <div className="pop-menu ctx-pop" data-menu role="dialog" aria-label="This chat's context">
      <div className="ctx-head">
        <span className="strong">Context {meter.percent}% full</span>
        <span className="mono dim small">
          {compactNumber(meter.used)} of {compactNumber(meter.window)} tokens
        </span>
      </div>
      <button type="button" className="menu-item stack ctx-opt" disabled={busy} onClick={() => run(() => onCompact(""))}>
        <span className="ctx-opt-name">
          <Stroke d={COMPACT_ICON} size={15} />
          Compact now
        </span>
        <span className="dim small">{inPlace ? "Claude summarises the chat and carries on in the same session." : "This agent can't compact in place, so it starts a fresh session with a recap."}</span>
      </button>
      {inPlace && !focusing && (
        <button type="button" className="menu-item stack ctx-opt" disabled={busy} onClick={() => setFocusing(true)}>
          <span className="ctx-opt-name">
            <Stroke d={ICON.pencil} size={15} />
            Compact with a focus note
          </span>
          <span className="dim small">Same, and tell it what to keep, like "the API decisions".</span>
        </button>
      )}
      {inPlace && focusing && (
        <form
          className="ctx-focus"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => onCompact(focus.trim()));
          }}
        >
          <input className="field" autoFocus aria-label="What to keep" placeholder="What should it keep?" value={focus} onChange={(e) => setFocus(e.target.value)} />
          <button type="submit" className="ctx-go" disabled={busy}>
            Compact
          </button>
        </form>
      )}
      <button type="button" className="menu-item stack ctx-opt" disabled={busy} onClick={() => run(onFresh)}>
        <span className="ctx-opt-name">
          <Stroke d={ICON.retry} size={15} />
          Start fresh with a recap
        </span>
        <span className="dim small">A new session that gets Sweatshop's short recap of this chat.</span>
      </button>
      <button type="button" className="menu-item stack ctx-opt" disabled={busy} onClick={() => run(onClear)}>
        <span className="ctx-opt-name">
          <Stroke d={ICON.close} size={15} />
          Clear (fresh start, no recap)
        </span>
        <span className="dim small">Unlike Compact, nothing is carried over: the agent forgets this chat. The chat stays visible above a divider.</span>
      </button>
    </div>
  );
}

/** The line under a reply when the chat is nearly full. */
export function CompactReminder({ onCompact, onDismiss }: { onCompact: () => void; onDismiss: () => void }) {
  return (
    <div className="ctx-remind" role="status">
      <span>This chat is nearly full. Compact it?</span>
      <button type="button" className="ctx-go" onClick={onCompact}>
        Compact
      </button>
      <button type="button" className="ctx-x" aria-label="Dismiss" title="Dismiss" onClick={onDismiss}>
        <Stroke d={ICON.close} size={12} width={2.4} />
      </button>
    </div>
  );
}

/** What a compaction left behind, as one quiet row in the chat. */
export function CompactNote({ before, after }: { before?: number; after?: number }) {
  return (
    <div className="compact-note">
      <Stroke d={ICON.tick} size={14} width={2.4} />
      {compactNote(before, after)}
    </div>
  );
}
