import { useCallback, type RefObject } from "react";
import type { RageLevel, Settings } from "../../shared/types";
import type { Sound } from "../../shared/sound";
import type { Banner, Shout } from "./Overlays";
import { nextShowing, useBlip } from "../../shared/useBlip";

const SHOUT_MS = 1400;
const BANNER_MS = 1400;
const FLASH_MS = 160;
const QUAKE_MS = 650;
const JOLT_MS = 80;
const BOX_SHAKE_MS = [220, 220, 300, 450] as const;

/** The words stamped over the floor, the white flash, and the shakes. */
export function useRageFx({ sfx, settingsRef, reduced }: { sfx: (sound: Sound) => void; settingsRef: RefObject<Settings>; reduced: boolean }) {
  const [shout, showShout] = useBlip<Shout | undefined>(undefined);
  const [banner, showBanner] = useBlip<Banner | undefined>(undefined);
  const [flash, showFlash] = useBlip(false);
  const [quaking, showQuake] = useBlip(false);
  const [boxShake, showBoxShake] = useBlip("");
  const [jolt, showJolt] = useBlip("");
  const shakes = useCallback(() => settingsRef.current.shake, [settingsRef]);

  const shoutWord = useCallback(
    (text: string, color: string, boxed = true, size?: number) => {
      showShout((s) => nextShowing(s, { text, color, boxed, size }), SHOUT_MS);
      sfx("stamp");
    },
    [sfx, showShout],
  );

  const bannerWord = useCallback(
    (text: string, sub: string) => {
      showBanner((b) => nextShowing(b, { text, sub }), BANNER_MS);
      sfx("ding");
    },
    [sfx, showBanner],
  );

  const quakeBox = useCallback(
    (level: RageLevel) => {
      if (shakes()) showBoxShake(`s${Math.max(1, level)}`, BOX_SHAKE_MS[level]);
    },
    [shakes, showBoxShake],
  );

  const quakeAll = useCallback(() => {
    if (shakes()) showQuake(true, QUAKE_MS);
  }, [shakes, showQuake]);

  const flashOnce = useCallback(() => {
    if (!reduced) showFlash(true, FLASH_MS);
  }, [reduced, showFlash]);

  /** The box jumps with each angry key, alternating so the animation restarts. */
  const joltBox = useCallback(() => {
    if (shakes()) showJolt((j) => (j === "j1" ? "j2" : "j1"), JOLT_MS);
  }, [shakes, showJolt]);

  return { shout, banner, flash, quaking, boxClass: [boxShake, jolt].filter(Boolean).join(" "), shoutWord, bannerWord, quakeBox, quakeAll, flashOnce, joltBox };
}

export type RageFx = ReturnType<typeof useRageFx>;
