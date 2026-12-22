import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import { STAGES, launchPlan } from "./app/launch";
import { prefersReducedMotion, showSplash } from "./app/splash";
import { CrashGuard, CrashScreen } from "./features/problems/CrashGuard";
import { watchUncaught } from "./shared/problems";
import { openSaves } from "./shared/saves";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

watchUncaught(window);
// linux.css drops the effects that are slow in Linux's web view.
if (navigator.platform.startsWith("Linux")) document.documentElement.dataset.os = "linux";

const nextPaint = () =>
  new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

// Saves are read before the app's modules load, since some of them read saves as they load.
async function start(host: HTMLElement) {
  const splash = showSplash(document.body);
  try {
    await openSaves();
    const { loadSettings } = await import("./shared/storage");
    splash.play(launchPlan(loadSettings().effects, prefersReducedMotion()));
    splash.status(STAGES.app);
    const { default: App } = await import("./app/App");
    createRoot(host).render(
      <StrictMode>
        <CrashGuard
          where="The window"
          fallback={(crash) => <CrashScreen crash={crash} />}
        >
          <App />
        </CrashGuard>
      </StrictMode>,
    );
    await nextPaint();
    splash.status(STAGES.ready);
    splash.ready();
  } finally {
    await splash.done();
  }
}

void start(root);
