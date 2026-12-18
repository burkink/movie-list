import { describe, expect, it } from "vitest";

import { timeAgo } from "./time-ago";

const at = "2026-12-18T10:00:00.000Z";
const after = (ms: number) => Date.parse(at) + ms;

describe("timeAgo", () => {
  it("reads naturally from seconds to weeks", () => {
    expect(timeAgo(at, after(20_000))).toBe("just now");
    expect(timeAgo(at, after(60_000))).toBe("1 minute ago");
    expect(timeAgo(at, after(45 * 60_000))).toBe("45 minutes ago");
    expect(timeAgo(at, after(3 * 3_600_000))).toBe("3 hours ago");
    expect(timeAgo(at, after(30 * 3_600_000))).toBe("yesterday");
    expect(timeAgo(at, after(4 * 86_400_000))).toBe("4 days ago");
    expect(timeAgo(at, after(20 * 86_400_000))).toBe("on 18 Dec 2026");
  });

  it("shows the date on the server, and never a negative age", () => {
    expect(timeAgo(at, null)).toBe("on 18 Dec 2026");
    expect(timeAgo(at, after(-5_000))).toBe("just now");
  });
});
