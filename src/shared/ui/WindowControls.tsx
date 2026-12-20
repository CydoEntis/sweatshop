import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState, type ReactNode } from "react";
import { isMac } from "../keys";

/** Window buttons fail outside the desktop app (in a plain browser, say); the window stays as it is. */
const quietly = (what: string) => (e: unknown) => console.warn(`couldn't ${what} the window`, e);

/**
 * Minimise, maximise and close, drawn by the app since the window has no system title bar. A Mac
 * keeps its own buttons, laid over the top bar.
 */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (isMac) return;
    let stop: (() => void) | undefined;
    let live = true;
    const win = getCurrentWindow();
    const read = () => win.isMaximized().then((m) => live && setMaximized(m), quietly("read"));
    read();
    win.onResized(read).then(
      (unlisten) => (live ? (stop = unlisten) : unlisten()),
      quietly("watch"),
    );
    return () => {
      live = false;
      stop?.();
    };
  }, []);
  if (isMac) return null;
  const win = () => getCurrentWindow();
  const maxLabel = maximized ? "Restore" : "Maximise";
  return (
    <div className="win-controls">
      <WinButton label="Minimise" onClick={() => void win().minimize().catch(quietly("minimise"))}>
        <path d="M1 5.5h8" stroke="currentColor" strokeWidth="1.2" />
      </WinButton>
      <WinButton label={maxLabel} onClick={() => void win().toggleMaximize().catch(quietly("maximise"))}>
        {maximized ? <path d="M3 1.5h5.5V7M1.5 3h5.5v5.5H1.5z" fill="none" stroke="currentColor" strokeWidth="1.1" /> : <rect x="1.5" y="1.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.1" />}
      </WinButton>
      <WinButton label="Close" className="win-btn win-close" onClick={() => void win().close().catch(quietly("close"))}>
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
