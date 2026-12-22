import { describe, expect, it } from "vitest";
import { recapNote, restartWithRecap, startOver } from "./handover";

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

describe("startOver", () => {
  it("drops the session and carries nothing into the next order", () => {
    expect(startOver({ badge: "4120", sessionId: "s1", handover: "old", handoverPending: true, shouts: 2, asks: true })).toMatchObject({
      sessionId: undefined,
      handover: undefined,
      handoverPending: false,
      asks: false,
      shouts: 2,
    });
  });
});
