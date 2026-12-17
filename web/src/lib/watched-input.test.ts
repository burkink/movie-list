import { describe, expect, it } from "vitest";

import { COMMENT_MAX, latestWatchDate, localToday, validateWatchedInput } from "./watched-input";

const LATEST = "2026-12-18";

describe("validateWatchedInput", () => {
  it("accepts a full entry and trims the comment", () => {
    expect(validateWatchedInput({ liked: true, watchedOn: "2026-12-17", comment: "  Great.  " }, LATEST)).toEqual({
      ok: true,
      value: { liked: true, watchedOn: "2026-12-17", comment: "Great." },
    });
  });

  it("treats an empty date and a blank comment as none", () => {
    expect(validateWatchedInput({ liked: false, watchedOn: "", comment: "   " }, LATEST)).toEqual({
      ok: true,
      value: { liked: false, watchedOn: null, comment: null },
    });
  });

  it("rejects bad input", () => {
    expect(validateWatchedInput(null, LATEST).ok).toBe(false);
    expect(validateWatchedInput({ liked: "yes" }, LATEST).ok).toBe(false);
    expect(validateWatchedInput({ liked: true, watchedOn: "2026-02-30" }, LATEST).ok).toBe(false);
    expect(validateWatchedInput({ liked: true, watchedOn: "17/12/2026" }, LATEST).ok).toBe(false);
    expect(validateWatchedInput({ liked: true, watchedOn: "2026-12-19" }, LATEST).ok).toBe(false); // future
    expect(validateWatchedInput({ liked: true, watchedOn: "1800-01-01" }, LATEST).ok).toBe(false);
    expect(validateWatchedInput({ liked: true, comment: 5 }, LATEST).ok).toBe(false);
    expect(validateWatchedInput({ liked: true, comment: "x".repeat(COMMENT_MAX + 1) }, LATEST).ok).toBe(false);
  });
});

describe("dates", () => {
  it("gives today in local time and tomorrow in UTC", () => {
    expect(localToday(new Date(2026, 11, 7, 23, 30))).toBe("2026-12-07");
    expect(latestWatchDate(new Date("2026-12-17T23:30:00Z"))).toBe("2026-12-18");
  });
});
