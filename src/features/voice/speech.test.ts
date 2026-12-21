import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeWorker {
  static all: FakeWorker[] = [];
  terminated = false;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage() {}
  terminate() {
    this.terminated = true;
  }
}

describe("the speech model's memory", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.all = [];
    vi.resetModules();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is let go once nobody has asked for it for a while, and comes back on the next ask", async () => {
    const speech = await import("./speech");
    speech.warmUp();
    expect(FakeWorker.all).toHaveLength(1);
    vi.advanceTimersByTime(speech.MODEL_IDLE_MS - 1);
    expect(FakeWorker.all[0]?.terminated).toBe(false);
    vi.advanceTimersByTime(2);
    expect(FakeWorker.all[0]?.terminated).toBe(true);
    expect(speech.modelReady()).toBe(false);
    speech.warmUp();
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[1]?.terminated).toBe(false);
  });

  it("is kept while a recording is still being turned into text", async () => {
    const speech = await import("./speech");
    void speech.transcribe(new Float32Array(16)).catch(() => {});
    vi.advanceTimersByTime(speech.MODEL_IDLE_MS * 2);
    expect(FakeWorker.all[0]?.terminated).toBe(false);
  });
});
