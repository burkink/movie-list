import { describe, expect, it } from "vitest";

import { DEFAULT_QUERY, parseWatchedQuery, watchedHref, watchedQueryString } from "./watched-params";

describe("parseWatchedQuery", () => {
  it("reads a full query", () => {
    expect(parseWatchedQuery({ sort: "year", liked: "1", decade: "1990", genre: "Drama" })).toEqual({
      sort: "year",
      liked: true,
      decade: 1990,
      genre: "Drama",
    });
    expect(parseWatchedQuery(new URLSearchParams("sort=title&genre=Science%20Fiction"))).toEqual({
      ...DEFAULT_QUERY,
      sort: "title",
      genre: "Science Fiction",
    });
  });

  it("falls back to defaults for anything invalid", () => {
    expect(parseWatchedQuery({})).toEqual(DEFAULT_QUERY);
    expect(
      parseWatchedQuery({ sort: "rating", liked: "yes", decade: "1995", genre: "x".repeat(41) }),
    ).toEqual(DEFAULT_QUERY);
    expect(parseWatchedQuery({ decade: "19900" }).decade).toBeNull();
    expect(parseWatchedQuery({ decade: "1800" }).decade).toBeNull();
    expect(parseWatchedQuery({ genre: "   " }).genre).toBeNull();
    expect(parseWatchedQuery({ sort: ["title", "year"] }).sort).toBe("title");
  });
});

describe("watchedQueryString", () => {
  it("leaves out defaults and round-trips", () => {
    expect(watchedQueryString(DEFAULT_QUERY)).toBe("");
    expect(watchedHref(DEFAULT_QUERY)).toBe("/watched");
    const query = { sort: "year" as const, liked: true, decade: 2000, genre: "Science Fiction" };
    const qs = watchedQueryString(query);
    expect(qs).toBe("sort=year&liked=1&decade=2000&genre=Science+Fiction");
    expect(parseWatchedQuery(new URLSearchParams(qs))).toEqual(query);
  });
});
