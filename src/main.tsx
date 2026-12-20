import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import App from "./app/App";
import { CrashGuard, CrashScreen } from "./features/problems/CrashGuard";
import { watchUncaught } from "./shared/problems";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

watchUncaught(window);

createRoot(root).render(
  <StrictMode>
    <CrashGuard where="The window" fallback={(crash) => <CrashScreen crash={crash} />}>
      <App />
    </CrashGuard>
  </StrictMode>,
);
