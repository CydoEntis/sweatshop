import { Component, type ErrorInfo, type ReactNode } from "react";
import { logLine } from "../../shared/problems";
import { CopyButton } from "../../shared/ui/ErrorNote";

export type Crash = { error: Error; stack: string };
type Props = { where: string; children: ReactNode; fallback: (crash: Crash, retry: () => void) => ReactNode };

const crashText = (where: string, { error, stack }: Crash) => `${where} crashed: ${error.message}\n${error.stack ?? ""}${stack}`;

/**
 * A bug while drawing would otherwise blank the whole window, with no way out but quitting.
 * This shows `fallback` instead, logs the crash, and `retry` draws the part again.
 */
export class CrashGuard extends Component<Props, { crash?: Crash }> {
  override state: { crash?: Crash } = {};

  static getDerivedStateFromError(error: unknown) {
    return { crash: { error: error instanceof Error ? error : new Error(String(error)), stack: "" } };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    const crash = { error: error instanceof Error ? error : new Error(String(error)), stack: info.componentStack ?? "" };
    this.setState({ crash });
    logLine(crashText(this.props.where, crash));
  }

  override render() {
    const { crash } = this.state;
    return crash ? this.props.fallback(crash, () => this.setState({ crash: undefined })) : this.props.children;
  }
}

/** The whole window broke. Orders run in the background service, so reloading loses nothing. */
export function CrashScreen({ crash }: { crash: Crash }) {
  return (
    <div className="crash-screen" role="alert">
      <div className="crash-card">
        <span className="disp it crash-title">Something broke.</span>
        <p className="dim">Sweatshop hit a bug and stopped drawing the window. Your projects and chats are saved, and orders that were running keep going in the background.</p>
        <pre className="error-raw mono">{crash.error.message}</pre>
        <span className="row gap8">
          <button type="button" className="btn-cream" onClick={() => window.location.reload()}>
            Reload
          </button>
          <span className="row gap6 small dim">
            <CopyButton text={crashText("The window", crash)} label="Copy the details" /> Copy the details to report it
          </span>
        </span>
      </div>
    </div>
  );
}

/** One chat broke: the rest of the app keeps working. */
export function PaneCrash({
  crash,
  retry,
  what = "This chat",
  still = "It's still saved. Try again, or switch to another project.",
}: {
  crash: Crash;
  retry: () => void;
  what?: string;
  still?: string;
}) {
  return (
    <div className="pane-crash" role="alert">
      <span className="strong">{what} hit a bug and couldn't be drawn.</span>
      <span className="small dim">{still}</span>
      <pre className="error-raw mono">{crash.error.message}</pre>
      <span className="row gap8">
        <button type="button" className="btn-cream" onClick={retry}>
          Try again
        </button>
        <CopyButton text={crashText(what, crash)} label="Copy the details" />
      </span>
    </div>
  );
}
