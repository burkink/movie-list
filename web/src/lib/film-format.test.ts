import { describe, expect, it } from "vitest";

import { describeFilm, formatRuntime, formatScore, formatWatchDate } from "./film-format";

describe("film formatting", () => {
  it("formats runtimes", () => {
    expect(formatRuntime(113)).toBe("1 h 53 min");
    expect(formatRuntime(45)).toBe("45 min");
    expect(formatRuntime(120)).toBe("2 h");
    expect(formatRuntime(null)).toBeNull();
    expect(formatRuntime(0)).toBeNull();
  });

  it("formats watch dates without shifting the day", () => {
    expect(formatWatchDate("2026-10-19")).toBe("19 Oct 2026");
    expect(formatWatchDate("2025-01-01")).toBe("1 Jan 2025");
    expect(formatWatchDate(null)).toBeNull();
    expect(formatWatchDate("19/10/2026")).toBeNull();
  });

  it("formats scores", () => {
    expect(formatScore(8.25)).toBe("8.3");
    expect(formatScore(0)).toBeNull();
    expect(formatScore(null)).toBeNull();
  });

  it("writes a meta description of about 160 characters", () => {
    expect(describeFilm("Heat", 1995, null)).toBe("Heat (1995) on Movie List.");
    expect(describeFilm("Heat", 1995, "Short.")).toBe("Short.");
    const long = "word ".repeat(60).trim();
    const d = describeFilm("Heat", 1995, long);
    expect(d.length).toBeLessThanOrEqual(158);
    expect(d.endsWith("word…")).toBe(true);
  });
});
