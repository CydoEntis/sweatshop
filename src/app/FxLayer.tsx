import type { RefObject } from "react";
import { BannerWord, ShoutWord, type Banner, type Shout } from "../features/rage/Overlays";

/**
 * The fire canvas and what flashes over the window. With the words off (or motion reduced), what
 * would have been shouted is still read out to a screen reader.
 */
export function FxLayer({ canvasRef, flash, shout, banner, accent, words }: { canvasRef: RefObject<HTMLCanvasElement | null>; flash: boolean; shout?: Shout; banner?: Banner; accent: string; words: boolean }) {
  return (
    <>
      <canvas ref={canvasRef} className="fx" aria-hidden />
      {flash && <div className="flash" />}
      {shout && words && <ShoutWord shout={shout} />}
      {banner && words && <BannerWord banner={banner} color={accent} />}
      {(shout || banner) && !words && (
        <div className="sr-only" role="status">
          {shout?.text ?? banner?.text}
        </div>
      )}
    </>
  );
}
