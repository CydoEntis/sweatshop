import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "../../shared/api";
import type { UpdateChannel } from "../../shared/types";

export type Offer = { version: string; current: string; notes?: string; date?: string };

export type Updates = {
  /** This copy's version. */
  version?: string;
  checking: boolean;
  /** A newer version on the boss's channel. */
  offer?: Offer;
  /** Why the last check or install failed. */
  error?: string;
  checkedAt?: number;
  /** Download progress while an update installs. */
  installing?: { done: number; total?: number };
  check: () => Promise<void>;
  install: () => Promise<void>;
};

/** Checks on launch once the window has painted, again whenever the window comes back after a while, and every hour. */
const FIRST_CHECK_MS = 3_000;
const CHECK_EVERY_MS = 60 * 60_000;
const RECHECK_AFTER_MS = 10 * 60_000;

export function useUpdates(channel: UpdateChannel): Updates {
  const [version, setVersion] = useState<string>();
  const [checking, setChecking] = useState(false);
  const [offer, setOffer] = useState<Offer>();
  const [error, setError] = useState<string>();
  const [checkedAt, setCheckedAt] = useState<number>();
  const [installing, setInstalling] = useState<Updates["installing"]>();
  const installingRef = useRef(false);
  const lastCheck = useRef(0);

  useEffect(() => {
    getVersion().then(setVersion, (e: unknown) => setError(errorText(e)));
  }, []);

  const check = useCallback(async () => {
    // A check would drop the update being installed.
    if (installingRef.current) return;
    lastCheck.current = Date.now();
    setChecking(true);
    try {
      const found = await invoke<Offer | null>("update_check", { channel });
      setOffer(found ?? undefined);
      setError(undefined);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setChecking(false);
      setCheckedAt(Date.now());
    }
  }, [channel]);

  useEffect(() => {
    // A switched channel offers what that channel has, not what the last one had.
    setOffer(undefined);
    const first = window.setTimeout(() => void check(), FIRST_CHECK_MS);
    const every = window.setInterval(() => void check(), CHECK_EVERY_MS);
    // Coming back to the window after a while counts like a launch: look again.
    const back = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheck.current > RECHECK_AFTER_MS) void check();
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [check]);

  const install = useCallback(async () => {
    installingRef.current = true;
    setInstalling({ done: 0 });
    setError(undefined);
    const stop = await listen<{ done: number; total?: number }>("update-progress", (e) => setInstalling(e.payload));
    try {
      // Restarts the app when it works, so nothing after this runs.
      await invoke("update_install");
    } catch (e) {
      setError(errorText(e));
      setInstalling(undefined);
      setOffer(undefined);
    } finally {
      installingRef.current = false;
      stop();
    }
  }, []);

  return { version, checking, offer, error, checkedAt, installing, check, install };
}
