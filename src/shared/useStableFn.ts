import { useCallback } from "react";
import { useLatest } from "./useLatest";

/** A function that stays the same one across renders and always runs the newest `fn`. For event handlers given to memoised parts. */
export function useStableFn<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useLatest(fn);
  return useCallback((...args: A) => latest.current(...args), [latest]);
}
