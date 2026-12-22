import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState, type ReactNode } from "react";
import { isMac } from "../keys";
import { desktopDrawsTitleBar, errorText } from "../api";
import { logLine, reportError } from "../problems";

const reportAs = (what: string) => (e: unknown) => reportError(`Couldn't ${what} the window`, e);
/** Only the button's look depends on these; a failure is worth a log line, not a card. */
const logAs = (what: string) => (e: unknown) => logLine(`couldn't ${what} the window: ${errorText(e)}`);

/**
 * Minimise, maximise and close, drawn by the app since the window has no system title bar. A Mac
 * keeps its own buttons, laid over the top bar, and so does a desktop that draws its own bar.
 */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  // Unknown until asked, so a desktop with its own bar never flashes a second set.
  const [ownButtons, setOwnButtons] = useState(false);
  useEffect(() => {
    if (isMac) return;
    desktopDrawsTitleBar().then((system) => setOwnButtons(!system), logAs("ask about"));
  }, []);
  useEffect(() => {
    if (isMac) return;
    let stop: (() => void) | undefined;
    let live = true;
    const win = getCurrentWindow();
    const read = () => win.isMaximized().then((m) => live && setMaximized(m), logAs("read"));
    read();
    win.onResized(read).then(
      (unlisten) => (live ? (stop = unlisten) : unlisten()),
      logAs("watch"),
    );
    return () => {
      live = false;
      stop?.();
    };
  }, []);
  if (isMac || !ownButtons) return null;
  const win = () => getCurrentWindow();
  const maxLabel = maximized ? "Restore" : "Maximise";
  return (
    <div className="win-controls">
      <WinButton label="Minimise" onClick={() => void win().minimize().catch(reportAs("minimise"))}>
        <path d="M1 5.5h8" stroke="currentColor" strokeWidth="1.2" />
      </WinButton>
      <WinButton label={maxLabel} onClick={() => void win().toggleMaximize().catch(reportAs("maximise"))}>
        {maximized ? <path d="M3 1.5h5.5V7M1.5 3h5.5v5.5H1.5z" fill="none" stroke="currentColor" strokeWidth="1.1" /> : <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.1" />}
      </WinButton>
      <WinButton label="Close" className="win-btn win-close" onClick={() => void win().close().catch(reportAs("close"))}>
        <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.2" />
      </WinButton>
    </div>
  );
}

function WinButton({ label, className = "win-btn", onClick, children }: { label: string; className?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={className} aria-label={label} title={label} onClick={onClick}>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
        {children}
      </svg>
    </button>
  );
}
