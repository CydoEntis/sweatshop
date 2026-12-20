import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import { CrashGuard, CrashScreen } from "./features/problems/CrashGuard";
import { watchUncaught } from "./shared/problems";
import { openSaves } from "./shared/saves";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

watchUncaught(window);

// Saves are read before the app's modules load, since some of them read saves as they load.
async function start(host: HTMLElement) {
  await openSaves();
  const { default: App } = await import("./app/App");
  createRoot(host).render(
    <StrictMode>
      <CrashGuard where="The window" fallback={(crash) => <CrashScreen crash={crash} />}>
        <App />
      </CrashGuard>
    </StrictMode>,
  );
}

void start(root);
