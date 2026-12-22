import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { notifyDesktop } from "../../shared/desktop";
import { play } from "../../shared/sound";
import type { Settings, ToastKind } from "../../shared/types";
import type { Bot } from "../bots/bots";
import { findReply, newId } from "../projects/floor";
import type { FloorApi } from "../projects/useFloor";
import { alertFor, toastKind, type Alert, type AlertKind } from "./notify";
import { reportError } from "../../shared/problems";

/** Alert cards shown at once. */
const MAX_ALERTS = 3;

export type SampleKind = Exclude<ToastKind, "achievement">;

/** A made-up card of one kind, to show what it looks like. */
function sampleAlert(kind: SampleKind, bot: Bot | undefined): Alert {
  const sample: Record<SampleKind, Omit<Alert, "id" | "projectId">> = {
    needs: { kind: "needs", title: "api-server needs you", body: "2 employees failed. The tests still don't pass." },
    done: { kind: "done", title: "roblox-extraction is done", body: "Fixed the export. 4 files changed, tests pass." },
    bot: { kind: "bot", title: `${bot?.name ?? "The Intern"} replied`, body: "Done!! Also I renamed main to main2, hope that's ok", look: bot?.look },
  };
  return { ...sample[kind], id: newId("al"), projectId: `preview-${kind}` };
}

type Deps = {
  floor: FloorApi;
  settingsRef: RefObject<Settings>;
  botsRef: RefObject<Bot[]>;
  /** Opens what a factory card is about: the floor, on that job. */
  openFactoryJob: (jobDir: string) => void;
};

/** Factory cards are about a job folder, not a project. */
const FACTORY = "factory:";

/** Cards, sounds and desktop notifications for orders that end out of sight, and what's unread. */
export function useAlerts({ floor, settingsRef, botsRef, openFactoryJob }: Deps) {
  const { floorRef, latest, select } = floor;
  const { selectedId } = floor.floor;
  const [alerts, setAlerts] = useState<Alert[]>([]);
  /** Projects and bot chats that finished or need the boss since they last looked at them. */
  const [unread, setUnread] = useState<Record<string, AlertKind>>({});
  const windowFocused = useRef(typeof document === "undefined" || document.hasFocus());

  const dismissAlert = useCallback((id: string) => setAlerts((all) => all.filter((a) => a.id !== id)), []);

  /** Shows a card, replacing an older one for the same project, for as long as the boss picked. */
  const pushAlert = useCallback(
    (alert: Alert) => {
      setAlerts((all) => [alert, ...all.filter((a) => a.projectId !== alert.projectId)].slice(0, MAX_ALERTS));
      const secs = settingsRef.current.notify.staySecs;
      if (secs > 0) setTimeout(() => dismissAlert(alert.id), secs * 1000);
    },
    [dismissAlert, settingsRef],
  );

  const openAlert = useCallback(
    (alert: Alert) => {
      dismissAlert(alert.id);
      if (alert.projectId.startsWith(FACTORY)) openFactoryJob(alert.projectId.slice(FACTORY.length));
      else if (latest(alert.projectId)) select(alert.projectId);
    },
    [dismissAlert, latest, openFactoryJob, select],
  );

  /** A card, sound and desktop notification, as the boss set them up for this kind. */
  const deliver = useCallback(
    (alert: Alert) => {
      const how = settingsRef.current.notify;
      if (!how.kinds[toastKind(alert.kind)]) return;
      if (how.sound) play("ding");
      if (how.inApp) pushAlert(alert);
      if (how.desktop && !windowFocused.current) void notifyDesktop(alert.title, alert.body).catch((e: unknown) => reportError("Couldn't show a desktop notification", e));
    },
    [pushAlert, settingsRef],
  );

  /** A factory job needs the boss. */
  const notifyFactory = useCallback((jobDir: string, title: string, body: string) => deliver({ id: newId("al"), projectId: FACTORY + jobDir, kind: "needs", title, body }), [deliver]);

  /** A sample card of one kind, from Settings → Notifications. */
  const previewAlert = useCallback((kind: SampleKind) => pushAlert(sampleAlert(kind, botsRef.current.find((b) => b.status !== "fired"))), [botsRef, pushAlert]);

  const markRead = useCallback(
    (projectId: string) =>
      setUnread((all) => {
        if (!(projectId in all)) return all;
        const { [projectId]: _seen, ...rest } = all;
        return rest;
      }),
    [],
  );
  useEffect(() => {
    if (selectedId) markRead(selectedId);
  }, [selectedId, markRead]);
  useEffect(() => {
    const on = () => {
      windowFocused.current = true;
      if (floorRef.current.selectedId) markRead(floorRef.current.selectedId);
    };
    const off = () => {
      windowFocused.current = false;
    };
    window.addEventListener("focus", on);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("focus", on);
      window.removeEventListener("blur", off);
    };
  }, [floorRef, markRead]);

  /** Tells the boss an order ended, unless they're looking right at it. */
  const notifyEnd = useCallback(
    (projectId: string, replyId: string) => {
      const p = latest(projectId);
      const reply = findReply(p, replyId);
      const alert = p && reply && alertFor(p, reply, newId("al"));
      // This very chat is on screen: the reply lands in front of the boss, so no toast, sound or
      // unread mark. Focus isn't the test: Windows often reports the window unfocused after a
      // drag or a click on the title bar, while the boss is plainly looking at it.
      const looking = floorRef.current.selectedId === projectId && document.visibilityState === "visible";
      if (!alert || looking) return;
      setUnread((all) => ({ ...all, [projectId]: alert.kind }));
      if (p.bot) alert.look = botsRef.current.find((b) => b.id === p.bot)?.look;
      deliver(alert);
    },
    [botsRef, deliver, floorRef, latest],
  );

  return { alerts, unread, dismissAlert, openAlert, previewAlert, notifyEnd, notifyFactory };
}
