import { describe, expect, it } from "vitest";
import type { Machine } from "../../shared/types";
import { liveStatus, planBusySend } from "./live";

const claude = { provider: "claude" as const };
const working = {};

describe("talking to a busy foreman", () => {
  it("reaches a local Claude foreman at once", () => {
    expect(liveStatus(claude, working)).toEqual({ live: true });
    expect(planBusySend({}, liveStatus(claude, working))).toBe("live");
  });

  it("waits in the queue for Codex, a team, another computer or a housekeeping order, and says why", () => {
    const why = (status: ReturnType<typeof liveStatus>) => (status.live ? "" : status.why);
    expect(why(liveStatus({ provider: "codex" }, working))).toMatch(/Codex/);
    expect(why(liveStatus({ ...claude, team: { pm: "x", bots: [] } } as never, working))).toMatch(/team/);
    expect(why(liveStatus({ ...claude, machine: { name: "box" } as Machine }, working))).toMatch(/ssh/);
    expect(why(liveStatus(claude, { compact: true }))).toMatch(/housekeeping/);
    expect(planBusySend({}, liveStatus({ provider: "codex" }, working))).toBe("queue");
  });

  it("has nothing live to reach when no order runs", () => {
    expect(liveStatus(claude, undefined).live).toBe(false);
  });

  it("queues a skill's call, which is an order and not a message", () => {
    expect(planBusySend({ skill: { name: "review" } }, { live: true })).toBe("queue");
  });
});
