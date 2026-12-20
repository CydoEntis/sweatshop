import { useCallback, useEffect, useState } from "react";
import { containerStatus, type ContainerStatus } from "../../shared/api";
import { reportError } from "../../shared/problems";

let asked: Promise<ContainerStatus> | undefined;
const listeners = new Set<(s: ContainerStatus) => void>();

function ask(again: boolean) {
  if (again || !asked) {
    const next = containerStatus();
    asked = next;
    next.then((s) => listeners.forEach((l) => l(s))).catch((e: unknown) => reportError("Couldn't check Docker", e));
  }
  return asked;
}

/** Docker's state, asked once and shared; `recheck` asks again, after Docker starts or the box is built. */
export function useContainerStatus(): { docker?: ContainerStatus; recheck: () => void } {
  const [docker, setDocker] = useState<ContainerStatus>();
  useEffect(() => {
    listeners.add(setDocker);
    // A failed check is reported by ask(); this copy only follows the answer.
    ask(false).then(setDocker, () => undefined);
    return () => {
      listeners.delete(setDocker);
    };
  }, []);
  const recheck = useCallback(() => void ask(true), []);
  return { docker, recheck };
}
