import { describe, expect, it } from "vitest";

import { filmRow, parseReleaseDate, pickTrailerKey, searchHit, type TmdbMovieDetails } from "./tmdb-map";

const FETCHED = new Date("2026-12-17T10:00:00Z");

const details: TmdbMovieDetails = {
  id: 1064213,
  imdb_id: "tt27527468",
  title: "Sorry, Baby",
  original_title: "Sorry, Baby",
  release_date: "2025-06-27",
  overview: "Something bad happened to Agnes.",
  poster_path: "/abc.jpg",
  genres: [{ name: "Drama" }, { name: "Comedy" }, { name: "Drama" }],
  production_countries: [{ name: "United States of America" }],
  spoken_languages: [{ english_name: "English", name: "English" }],
  runtime: 103,
  vote_average: 7.1,
  revenue: 0,
  credits: {
    cast: [
      { name: "Second", order: 1 },
      { name: "First", order: 0 },
      ...Array.from({ length: 12 }, (_, i) => ({ name: `Extra ${i}`, order: i + 2 })),
    ],
    crew: [
      { name: "Eva Victor", job: "Director", department: "Directing" },
      { name: "Eva Victor", job: "Writer", department: "Writing" },
      { name: "Someone", job: "Editor", department: "Editing" },
    ],
  },
  videos: {
    results: [
      { site: "YouTube", key: "teaser", type: "Teaser", official: true },
      { site: "Vimeo", key: "vimeo", type: "Trailer", official: true },
      { site: "YouTube", key: "unofficial", type: "Trailer", official: false },
      { site: "YouTube", key: "official", type: "Trailer", official: true },
    ],
  },
};

describe("filmRow", () => {
  it("maps TMDB details like the legacy import does", () => {
    const row = filmRow(details, FETCHED);
    expect(row).toMatchObject({
      tmdbId: 1064213,
      imdbId: "tt27527468",
      title: "Sorry, Baby",
      year: 2025,
      releaseDate: "2025-06-27",
      trailerKey: "official",
      genres: ["Drama", "Comedy"],
      directors: ["Eva Victor"],
      writers: ["Eva Victor"],
      countries: ["United States of America"],
      languages: ["English"],
      runtime: 103,
      voteAverage: 7.1,
      revenue: null, // TMDB's 0 means unknown
      fetchedAt: FETCHED,
    });
    expect(row.topCast).toHaveLength(10);
    expect(row.topCast.slice(0, 2)).toEqual(["First", "Second"]);
  });

  it("copes with a bare record", () => {
    const row = filmRow({ id: 7, original_title: "Original", release_date: "" }, FETCHED);
    expect(row).toMatchObject({
      title: "Original",
      year: null,
      releaseDate: null,
      imdbId: null,
      trailerKey: null,
      genres: [],
      topCast: [],
      runtime: null,
      voteAverage: null,
    });
  });
});

describe("pickTrailerKey", () => {
  it("prefers trailers over teasers and official over unofficial, YouTube only", () => {
    expect(pickTrailerKey(details.videos?.results)).toBe("official");
    expect(pickTrailerKey([{ site: "YouTube", key: "t", type: "Teaser" }])).toBe("t");
    expect(pickTrailerKey([{ site: "YouTube", key: "c", type: "Clip" }])).toBeNull();
    expect(pickTrailerKey(null)).toBeNull();
  });
});

describe("parseReleaseDate and searchHit", () => {
  it("accepts only real ISO dates", () => {
    expect(parseReleaseDate("2025-06-27")).toBe("2025-06-27");
    expect(parseReleaseDate("2025-02-30")).toBeNull();
    expect(parseReleaseDate("")).toBeNull();
    expect(parseReleaseDate(undefined)).toBeNull();
  });

  it("turns a search result into a palette hit", () => {
    expect(searchHit({ id: 1, title: "A", release_date: "1999-01-01", poster_path: "/p.jpg" })).toEqual({
      tmdbId: 1,
      title: "A",
      year: 1999,
      posterPath: "/p.jpg",
    });
    expect(searchHit({ id: 2, release_date: "" })).toEqual({ tmdbId: 2, title: "Untitled", year: null, posterPath: null });
  });
});
