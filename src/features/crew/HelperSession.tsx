import { useLayoutEffect, useRef, useState, type KeyboardEvent, type UIEvent } from "react";
import { canSlip, elapsed } from "./crew";
import { compactNumber } from "../../shared/format";
import { department } from "../composer/skills";
import type { Helper } from "../../shared/types";
import { HelperTile } from "./Avatars";
import { SendButtons } from "../composer/BoxFoot";
import { ICON, Stroke } from "../../shared/ui/Icons";
import { FireButton } from "./FireButton";
import { HelperChanges } from "./HelperChanges";
import { HelperMessages } from "./HelperMessages";
import { aboutHelper, changedFiles, helperLabel, helperRef, hiredBy, statusPill } from "./helperChat";

/** How close to the bottom counts as at it, in pixels. */
const NEAR_BOTTOM = 8;

const CLOCK = "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z";
const COINS = "M12 3v18M16 7.5H10a2.5 2.5 0 0 0 0 5h4a2.5 2.5 0 0 1 0 5H8";

/** Stays at the newest message until the reader scrolls up; then `missed` says something new came. */
function useStickToBottom(changed: string, follow: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [missed, setMissed] = useState(false);
  // Coming back to the chat lands on its newest message.
  useLayoutEffect(() => {
    if (follow) stick.current = true;
  }, [follow]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!follow) {
      el.scrollTop = 0;
      stick.current = false;
      setMissed(false);
    } else if (stick.current) el.scrollTop = el.scrollHeight;
    else setMissed(true);
  }, [changed, follow]);
  const onScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM;
    if (stick.current) setMissed(false);
  };
  const toBottom = () => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  return { box, missed, onScroll, toBottom };
}

function Header({ helper, now, back, changes, view, onClose, onView, onSlip, onFire }: { helper: Helper; now: number; back: string; changes: number; view: "chat" | "changes"; onClose: () => void; onView: (v: "chat" | "changes") => void; onSlip: () => void; onFire?: (id: string) => void }) {
  const pill = statusPill(helper);
  return (
    <div className="hs-head">
      <button type="button" className="hs-back" aria-label={`Back to ${back}`} title={`Back to ${back}`} onClick={onClose}>
        <Stroke d={ICON.left} size={16} width={2.4} />
      </button>
      <HelperTile look={helper.look} />
      <div className="hs-titles">
        <div className="hs-title-row">
          <span className="disp it hs-title">{helper.task}</span>
          <span className={`hs-pill ${pill.tone}`}>
            {pill.tone === "work" && <i className="hs-pulse" />}
            {pill.word}
          </span>
        </div>
        <div className="hs-sub mono">
          <span className="hs-who ellipsis">
            {helperLabel(helper.badge)} · {department(helper.task)} · hired by {hiredBy(helper)}
          </span>
          <span className="hs-stat">
            <Stroke d={CLOCK} size={12} width={2} />
            {elapsed(helper, now)}
          </span>
          <span className="hs-stat">
            <Stroke d={ICON.lines} size={12} width={2} />
            {helper.tools} steps
          </span>
          <span className="hs-stat">
            <Stroke d={COINS} size={12} width={2} />
            {compactNumber(helper.tokens)} tokens
          </span>
        </div>
      </div>
      <button type="button" className="hs-btn" aria-pressed={view === "changes"} onClick={() => onView(view === "changes" ? "chat" : "changes")}>
        <Stroke d={ICON.branch} size={14} width={2} />
        {view === "changes" ? "Back to chat" : "Changes"}
        <span className="hs-btn-n">{changes}</span>
      </button>
      <FireButton h={helper} onFire={onFire} text />
      {helper.firing && <span className="fire-wait mono">stopping…</span>}
      {canSlip(helper) && (
        <button type="button" className="slip-outline" onClick={onSlip}>
          Clear
        </button>
      )}
    </div>
  );
}

/** Helpers only take orders from the foreman, so this box hands what is typed back to the project chat. */
function Box({ onAsk }: { onAsk: (typed: string) => void }) {
  const [typed, setTyped] = useState("");
  const send = () => typed.trim() && onAsk(typed);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };
  return (
    <div className="hs-foot">
      <div className="composer-inner">
        <div className="box">
          <label htmlFor="helper-note" className="sr-only">
            Tell the foreman about this employee
          </label>
          <textarea id="helper-note" rows={2} value={typed} placeholder="Tell the foreman about this employee…" onChange={(e) => setTyped(e.target.value)} onKeyDown={onKey} />
          <div className="box-foot">
            <span className="grow" />
            <SendButtons level={0} busy={false} stopping={false} hasWords={Boolean(typed.trim())} canSend={Boolean(typed.trim())} sendKey="Enter" shutUpKey="" onSubmit={send} onStop={() => undefined} />
          </div>
        </div>
        <div className="box-note">Employees only take orders from the foreman. This goes to the foreman&apos;s chat.</div>
      </div>
    </div>
  );
}

/** One helper's work as a chat: the order, what it said and did, and its report. Read-only; notes go to the foreman. */
export function HelperSession({
  helper,
  folder,
  now,
  back,
  onClose,
  onSlip,
  onFire,
  onAsk,
  onToast,
}: {
  helper: Helper;
  folder: string;
  now: number;
  /** Where the back button goes: the name of the chat this helper works for. */
  back: string;
  onClose: () => void;
  onSlip: () => void;
  /** Fires this helper while it works; absent when the agent can't stop one helper alone. */
  onFire?: (id: string) => void;
  /** Hands words to the project chat's message box, to edit and send. */
  onAsk: (words: string) => void;
  onToast: (text: string) => void;
}) {
  const [view, setView] = useState<"chat" | "changes">("chat");
  const files = changedFiles(helper.log, folder);
  const { box, missed, onScroll, toBottom } = useStickToBottom(`${view}:${helper.log.length}:${helper.status}:${helper.outcome ?? ""}`, view === "chat");

  return (
    <div role="region" aria-label="Employee session" className="session">
      <Header helper={helper} now={now} back={back} changes={files.length} view={view} onClose={onClose} onView={setView} onSlip={onSlip} onFire={onFire} />
      <div className="scrolly hs-scroll" ref={box} onScroll={onScroll}>
        <div className="hs-col">
          {view === "changes" ? (
            <HelperChanges files={files} />
          ) : (
            <>
              <div className="order">
                <div className="bubble-me">{helper.task}</div>
                <div className="order-meta">
                  From {hiredBy(helper)} · {helperRef(helper.badge)}
                </div>
              </div>
              <HelperMessages helper={helper} folder={folder} onChanges={() => setView("changes")} onAsk={onAsk} onToast={onToast} />
            </>
          )}
        </div>
      </div>
      {missed && (
        <button type="button" className="to-latest missed hs-latest" onClick={toBottom}>
          <Stroke d={ICON.down} size={13} width={2.4} />
          New messages
        </button>
      )}
      <Box onAsk={(typed) => onAsk(aboutHelper(helper, typed))} />
    </div>
  );
}
