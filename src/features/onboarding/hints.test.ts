import { describe, expect, it } from "vitest";
import { Hints } from "./hints";

const fresh = (saved?: ConstructorParameters<typeof Hints>[0]) => {
  const saves: unknown[] = [];
  return { hints: new Hints(saved, (s) => saves.push(s)), saves };
};

describe("hints", () => {
  it("shows one ready hint at a time, in their order", () => {
    const { hints } = fresh();
    hints.setReady("bots", true);
    expect(hints.current()).toBe("bots");
    // An earlier hint becoming ready doesn't take over one on screen.
    hints.setReady("rage", true);
    expect(hints.current()).toBe("bots");
    hints.dismiss("bots");
    expect(hints.current()).toBe("rage");
  });

  it("hides a hint whose moment passed without counting it as seen", () => {
    const { hints } = fresh();
    hints.setReady("shutUp", true);
    hints.setReady("shutUp", false);
    expect(hints.current()).toBeUndefined();
    hints.setReady("shutUp", true);
    expect(hints.current()).toBe("shutUp");
  });

  it("never shows a seen hint again until they're reset", () => {
    const { hints, saves } = fresh({ seen: ["rage"], off: false });
    hints.setReady("rage", true);
    expect(hints.current()).toBeUndefined();
    hints.reset();
    expect(hints.current()).toBe("rage");
    expect(saves.at(-1)).toEqual({ seen: [], off: false });
  });

  it("shows nothing while switched off or paused", () => {
    const { hints } = fresh();
    hints.setReady("crew", true);
    hints.setPaused(true);
    expect(hints.current()).toBeUndefined();
    hints.setPaused(false);
    hints.setOn(false);
    expect(hints.current()).toBeUndefined();
    expect(hints.isOn()).toBe(false);
  });

  it("ignores hints a later build no longer has", () => {
    const { hints } = fresh({ seen: ["gone" as never, "crew"] });
    hints.setReady("crew", true);
    expect(hints.current()).toBeUndefined();
  });
});
