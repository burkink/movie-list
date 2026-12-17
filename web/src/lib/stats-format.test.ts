import { describe, expect, it } from "vitest";

import { filmsLabel, likedShare, monthName, monthTick, niceScale } from "./stats-format";

describe("niceScale", () => {
  it("rounds the top up to a clean step", () => {
    expect(niceScale(11)).toEqual({ top: 15, ticks: [0, 5, 10, 15] });
    expect(niceScale(435)).toEqual({ top: 600, ticks: [0, 200, 400, 600] });
    expect(niceScale(435, 5)).toEqual({ top: 500, ticks: [0, 100, 200, 300, 400, 500] });
  });

  it("copes with small and empty data", () => {
    expect(niceScale(3)).toEqual({ top: 3, ticks: [0, 1, 2, 3] });
    expect(niceScale(0)).toEqual({ top: 1, ticks: [0, 1] });
  });
});

describe("month labels", () => {
  it("names months short and long", () => {
    expect(monthName("2026-08")).toBe("Aug");
    expect(monthName("2026-08", "long")).toBe("August 2026");
  });

  it("marks quarter starts, with the year on January and the first month", () => {
    expect(monthTick("2025-04", 0)).toEqual({ label: "Apr", year: "2025" });
    expect(monthTick("2025-05", 1)).toBeNull();
    expect(monthTick("2025-07", 3)).toEqual({ label: "Jul", year: null });
    expect(monthTick("2026-01", 9)).toEqual({ label: "Jan", year: "2026" });
    expect(monthTick("2025-06", 0)).toEqual({ label: "Jun", year: "2025" });
  });
});

describe("likedShare and filmsLabel", () => {
  it("rounds to a whole percent and handles zero", () => {
    expect(likedShare(435, 147)).toBe(34);
    expect(likedShare(0, 0)).toBe(0);
  });

  it("pluralises and groups thousands", () => {
    expect(filmsLabel(1)).toBe("1 film");
    expect(filmsLabel(1200)).toBe("1,200 films");
  });
});
