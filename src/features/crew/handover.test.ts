import { describe, expect, it } from "vitest";
import { recapNote, restartWithRecap } from "./handover";

describe("restartWithRecap", () => {
  it("drops the session and queues the recap for the next order", () => {
    const f = restartWithRecap({ badge: "4120", sessionId: "s1", shouts: 3, asks: true }, "the recap");
    expect(f).toEqual({ badge: "4120", sessionId: undefined, handover: "the recap", handoverPending: true, recap: true, shouts: 3, asks: false });
  });

  it("queues nothing when the chat has nothing to recap", () => {
    const f = restartWithRecap({ badge: "4120", sessionId: "s1", shouts: 0 }, "");
    expect(f).toMatchObject({ handover: undefined, handoverPending: false });
    expect(recapNote("")).toBe("");
    expect(recapNote("x")).toMatch(/recap/);
  });
});
