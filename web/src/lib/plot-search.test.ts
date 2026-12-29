import { describe, expect, it } from "vitest";

import { parsePlotSearch } from "./plot-search";

const search = { description: "someone relives the same day", decade: null, genre: null, language: null, hiddenGems: false };

describe("parsePlotSearch", () => {
  it("takes a description with or without filters, and trims it", () => {
    expect(parsePlotSearch({ ...search, description: "  a heist  " })).toEqual({ ...search, description: "a heist" });
    const filtered = { ...search, decade: 1990, genre: "Science fiction", language: "fr", hiddenGems: true };
    expect(parsePlotSearch(filtered)).toEqual(filtered);
  });

  it("drops fields it doesn't know", () => {
    expect(parsePlotSearch({ ...search, exclude: [1] })).toEqual(search);
  });

  it.each(["", "ab", "  ab  ", "x".repeat(301), "\ud800 broken", 7, null, undefined])("refuses the description %j", (description) => {
    expect(parsePlotSearch({ ...search, description })).toBeNull();
  });

  it("counts an emoji as one character, like the API", () => {
    expect(parsePlotSearch({ ...search, description: "🎬🎬" })).toBeNull();
    expect(parsePlotSearch({ ...search, description: "🎬".repeat(300) })).not.toBeNull();
  });

  it.each([
    { decade: 1995 },
    { decade: "1990" },
    { decade: 1880 },
    { genre: "Romcom" },
    { language: "English" },
    { language: "constructor" },
    { hiddenGems: "yes" },
    { decade: undefined },
  ])("refuses the filter %j", (filter) => {
    expect(parsePlotSearch({ ...search, ...filter })).toBeNull();
  });

  it.each([null, "text", 3, []])("refuses the body %j", (body) => {
    expect(parsePlotSearch(body)).toBeNull();
  });
});
