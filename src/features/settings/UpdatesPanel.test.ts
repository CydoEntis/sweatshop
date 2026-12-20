import { describe, expect, it } from "vitest";
import { sinceText } from "./UpdatesPanel";

const MIN = 60_000;

describe("sinceText", () => {
  it("says how long ago, in minutes then hours", () => {
    expect(sinceText(0, 30_000)).toBe("just now");
    expect(sinceText(0, MIN)).toBe("1 minute ago");
    expect(sinceText(0, 59 * MIN)).toBe("59 minutes ago");
    expect(sinceText(0, 60 * MIN)).toBe("1 hour ago");
    expect(sinceText(0, 180 * MIN)).toBe("3 hours ago");
  });
});
