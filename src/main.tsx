import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import { showSplash } from "./app/splash";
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
  const splash = showSplash(
    document.body,
    matchMedia("(prefers-reduced-motion: reduce)").matches ? "calm" : "burst",
  );
  try {
    await openSaves();
    const { loadSettings } = await import("./shared/storage");
    if (loadSettings().effects === "off") splash.calm();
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
  } finally {
    await splash.done();
  }
}

void start(root);
