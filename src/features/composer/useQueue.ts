import { useCallback, useState } from "react";
import type { Outgoing } from "./Composer";

type Queues = Record<string, Outgoing[]>;

/** Orders sent while the foreman is busy, by project, waiting their turn. */
export function useQueue() {
  const [queue, setQueue] = useState<Queues>({});

  const change = useCallback((projectId: string, edit: (list: Outgoing[]) => Outgoing[]) => setQueue((q) => ({ ...q, [projectId]: edit(q[projectId] ?? []) })), []);

  const add = useCallback((projectId: string, out: Outgoing) => change(projectId, (list) => [...list, out]), [change]);
  /** Puts an order at the front, to go next. */
  const jump = useCallback((projectId: string, out: Outgoing) => change(projectId, (list) => [out, ...list]), [change]);
  const takeNext = useCallback((projectId: string) => change(projectId, (list) => list.slice(1)), [change]);
  const remove = useCallback((projectId: string, index: number) => change(projectId, (list) => list.filter((_, j) => j !== index)), [change]);
  const rewrite = useCallback(
    (projectId: string, index: number, words: string) => change(projectId, (list) => list.map((o, j) => (j === index ? { ...o, words } : o))),
    [change],
  );
  /** Moves a waiting order to the front. */
  const promote = useCallback(
    (projectId: string, index: number) =>
      setQueue((q) => {
        const list = q[projectId] ?? [];
        const picked = list[index];
        return picked ? { ...q, [projectId]: [picked, ...list.filter((_, j) => j !== index)] } : q;
      }),
    [],
  );
  const drop = useCallback((projectId: string) => setQueue(({ [projectId]: _dropped, ...rest }) => rest), []);

  return { queue, add, jump, takeNext, remove, rewrite, promote, drop };
}

export type Queue = ReturnType<typeof useQueue>;
