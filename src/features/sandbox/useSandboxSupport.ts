import { useEffect, useState } from "react";
import { sandboxSupport, type SandboxSupport } from "../../shared/api";
import { reportError } from "../../shared/problems";

let asked: Promise<SandboxSupport> | undefined;

/** Asked once per window: what's installed doesn't change while it's open. */
export function useSandboxSupport(): SandboxSupport | undefined {
  const [support, setSupport] = useState<SandboxSupport>();
  useEffect(() => {
    let live = true;
    asked ??= sandboxSupport();
    asked.then((s) => live && setSupport(s)).catch((e: unknown) => reportError("Couldn't check for a sandbox", e));
    return () => {
      live = false;
    };
  }, []);
  return support;
}
