import { useEffect, useRef, type RefObject } from "react";
import type { Settings } from "../../shared/types";
import { effectsOf } from "./effects";
import { Fx } from "./fx";
import type { Heat } from "./useHeat";
import type { Stage } from "./useStage";

/** The fire: one canvas, not running at all when motion is reduced. */
export function useFire({ stage, heat, settingsRef, reduced }: { stage: Stage; heat: Heat; settingsRef: RefObject<Settings>; reduced: boolean }) {
  const fxRef = useRef<Fx | null>(null);
  const { canvas: canvasRef, box, rectOf } = stage;
  const { selectedHeat, rush } = heat;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduced) return;
    const fx = new Fx(canvas, {
      heat: selectedHeat,
      box: () => {
        const r = rectOf(box);
        return r?.w ? r : null;
      },
      typing: rush,
      flames: () => effectsOf(settingsRef.current.effects, false).flames,
      embers: () => effectsOf(settingsRef.current.effects, false).embers,
    });
    fxRef.current = fx;
    fx.start();
    return () => {
      fx.stop();
      fxRef.current = null;
    };
  }, [box, canvasRef, rectOf, reduced, rush, selectedHeat, settingsRef]);

  return fxRef;
}
