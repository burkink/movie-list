import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";

import { DEFAULT_QUERY, WATCHED_SORTS, type WatchedQuery } from "./watched-params";
import { countWatched, decodeCursor, encodeCursor, fetchWatchedFacets, fetchWatchedPage } from "./watched-query";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const OWNER = "74071301";

type Seed = {
  id: number;
  title: string;
  year: number | null;
  genres: string[];
  liked: boolean | null;
  watchedOn: string | null;
  createdAt: string;
};

// Edge cases on purpose: shared watch dates, identical creation times (to the microsecond),
// films without a year or a watch date, titles equal apart from case, empty genres.
const SEED: Seed[] = [
  { id: 1, title: "Alpha", year: 1999, genres: ["Drama"], liked: true, watchedOn: "2026-10-19", createdAt: "2020-01-01 00:01:00+00" },
  { id: 2, title: "alpha", year: 1999, genres: ["Comedy"], liked: false, watchedOn: "2026-10-19", createdAt: "2020-01-01 00:02:00+00" },
  { id: 3, title: "Bravo", year: 2004, genres: ["Drama", "Comedy"], liked: true, watchedOn: "2026-10-19", createdAt: "2020-01-01 00:02:00+00" },
  { id: 4, title: "Charlie", year: null, genres: ["Drama"], liked: null, watchedOn: "2025-05-02", createdAt: "2020-01-01 00:04:00+00" },
  { id: 5, title: "Delta", year: 2011, genres: [], liked: true, watchedOn: null, createdAt: "2020-01-01 00:05:00.123456+00" },
  { id: 6, title: "Echo", year: 1985, genres: ["Horror"], liked: false, watchedOn: null, createdAt: "2020-01-01 00:06:00+00" },
  { id: 7, title: "foxtrot", year: 1989, genres: ["Drama"], liked: false, watchedOn: null, createdAt: "2020-01-01 00:07:00+00" },
  { id: 8, title: "Golf", year: 2004, genres: ["Comedy"], liked: true, watchedOn: null, createdAt: "2020-01-01 00:08:00+00" },
  { id: 9, title: "Hotel", year: 2020, genres: ["Drama"], liked: false, watchedOn: null, createdAt: "2020-01-01 00:09:00+00" },
  { id: 10, title: "India", year: null, genres: ["Horror", "Drama"], liked: true, watchedOn: null, createdAt: "2020-01-01 00:10:00+00" },
  { id: 11, title: "Juliet", year: 1999, genres: ["Drama"], liked: false, watchedOn: null, createdAt: "2020-01-01 00:11:00+00" },
  { id: 12, title: "Kilo", year: 2023, genres: ["Comedy"], liked: false, watchedOn: null, createdAt: "2020-01-01 00:12:00+00" },
  { id: 13, title: "Lima", year: 1985, genres: ["Drama"], liked: true, watchedOn: null, createdAt: "2020-01-01 00:13:00+00" },
  { id: 14, title: "Mike", year: 2011, genres: ["Drama"], liked: false, watchedOn: null, createdAt: "2020-01-01 00:05:00.123456+00" },
];

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  for (const f of SEED) {
    await pg.query(`insert into films (tmdb_id, title, year, genres, poster_path) values ($1, $2, $3, $4, $5)`, [
      f.id,
      f.title,
      f.year,
      f.genres,
      f.id % 3 ? `/p${f.id}.jpg` : null,
    ]);
    await pg.query(
      `insert into user_films (user_id, tmdb_id, status, liked, watched_on, comment, created_at) values ($1, $2, 'watched', $3, $4, 'secret', $5)`,
      [OWNER, f.id, f.liked, f.watchedOn, f.createdAt],
    );
  }
  // Rows that must never appear: a Watchlist film and another user's film.
  await pg.exec(
    `insert into films (tmdb_id, title, year, genres) values (15, 'Watchlisted', 2000, '{Drama,Western}'), (16, 'Theirs', 1950, '{Drama}')`,
  );
  await pg.query(`insert into user_films (user_id, tmdb_id, status) values ($1, 15, 'watchlist')`, [OWNER]);
  await pg.query(`insert into user_films (user_id, tmdb_id, status, liked) values ('someone-else', 16, 'watched', true)`);
});

afterAll(async () => {
  await pg.close();
});

// ---- Reference implementation in plain JS ------------------------------------------------------

const desc = <T extends string | number>(a: T | null, b: T | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? 1 : -1);
const asc = <T extends string | number>(a: T, b: T) => (a === b ? 0 : a < b ? -1 : 1);
const micros = (ts: string) => {
  const frac = ts.match(/\.(\d+)/)?.[1] ?? "";
  return Date.parse(ts.replace(" ", "T").replace(/\.\d+/, "").replace("+00", "Z")) * 1000 + Number(frac.padEnd(6, "0"));
};

function expected(q: WatchedQuery): number[] {
  return SEED.filter(
    (f) =>
      (!q.liked || f.liked === true) &&
      (q.decade === null || (f.year !== null && f.year >= q.decade && f.year <= q.decade + 9)) &&
      (!q.genre || f.genres.includes(q.genre)),
  )
    .sort((a, b) => {
      if (q.sort === "recent")
        return desc(a.watchedOn, b.watchedOn) || desc(micros(a.createdAt), micros(b.createdAt)) || desc(a.id, b.id);
      if (q.sort === "year")
        return desc(a.year, b.year) || asc(a.title.toLowerCase(), b.title.toLowerCase()) || asc(a.id, b.id);
      return asc(a.title.toLowerCase(), b.title.toLowerCase()) || asc(a.id, b.id);
    })
    .map((f) => f.id);
}

async function allPages(query: WatchedQuery, limit: number) {
  const seen: number[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 50; i++) {
    const page = await fetchWatchedPage(db, OWNER, query, cursor, limit);
    seen.push(...page.items.map((f) => f.tmdbId));
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return seen;
}

const FILTERS = [
  { liked: false, decade: null, genre: null },
  { liked: true, decade: null, genre: null },
  { liked: false, decade: 1990, genre: null },
  { liked: false, decade: null, genre: "Drama" },
  { liked: true, decade: null, genre: "Drama" },
  { liked: false, decade: 2000, genre: "Comedy" },
  { liked: true, decade: 1980, genre: "Drama" },
  { liked: false, decade: 1950, genre: null }, // only another user's film: nothing matches
  { liked: false, decade: null, genre: "Western" }, // only a Watchlist film: nothing matches
];

describe("fetchWatchedPage", () => {
  it("orders recently watched by watch date (undated last), then creation time, then TMDB id", async () => {
    const { items } = await fetchWatchedPage(db, OWNER, DEFAULT_QUERY, null, 100);
    expect(items.map((f) => f.tmdbId)).toEqual([3, 2, 1, 4, 13, 12, 11, 10, 9, 8, 7, 6, 14, 5]);
  });

  it("orders by year newest first (no year last), then title A–Z ignoring case", async () => {
    const { items } = await fetchWatchedPage(db, OWNER, { ...DEFAULT_QUERY, sort: "year" }, null, 100);
    expect(items.map((f) => f.tmdbId)).toEqual([12, 9, 5, 14, 3, 8, 1, 2, 11, 7, 6, 13, 4, 10]);
  });

  it("orders by title A–Z ignoring case, ties broken by TMDB id", async () => {
    const { items } = await fetchWatchedPage(db, OWNER, { ...DEFAULT_QUERY, sort: "title" }, null, 100);
    expect(items.map((f) => f.tmdbId)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });

  for (const sort of WATCHED_SORTS) {
    for (const filters of FILTERS) {
      const query = { sort, ...filters };
      it(`pages through ${JSON.stringify(query)} exactly once at any page size`, async () => {
        const want = expected(query);
        for (const size of [1, 2, 3, 5, 14]) {
          expect(await allPages(query, size)).toEqual(want);
        }
        expect(await countWatched(db, OWNER, filters)).toBe(want.length);
      });
    }
  }

  it("returns only public fields and never another user's or Watchlist rows", async () => {
    const { items } = await fetchWatchedPage(db, OWNER, DEFAULT_QUERY, null, 100);
    expect(Object.keys(items[0]).sort()).toEqual(["liked", "posterPath", "title", "tmdbId", "year"]);
    expect(JSON.stringify(items)).not.toContain("secret");
    expect(items.map((f) => f.tmdbId)).not.toContain(15);
    expect(items.map((f) => f.tmdbId)).not.toContain(16);
    expect(items.find((f) => f.tmdbId === 4)?.liked).toBe(false);
  });
});

describe("cursors", () => {
  it("treats a malformed cursor, or one from another sort, as the first page", async () => {
    const first = await fetchWatchedPage(db, OWNER, DEFAULT_QUERY, null, 3);
    expect(await fetchWatchedPage(db, OWNER, DEFAULT_QUERY, "not-a-cursor", 3)).toEqual(first);
    const titleCursor = (await fetchWatchedPage(db, OWNER, { ...DEFAULT_QUERY, sort: "title" }, null, 3)).nextCursor;
    expect(await fetchWatchedPage(db, OWNER, DEFAULT_QUERY, titleCursor, 3)).toEqual(first);
  });

  it("rejects key values that would not cast", () => {
    const good = { s: "recent" as const, k: ["2026-10-19", "2020-01-01 00:01:00+00", "1"] };
    expect(decodeCursor(encodeCursor(good), "recent")).toEqual(good);
    expect(decodeCursor(encodeCursor({ ...good, k: [null, "2020-01-01 00:01:00+00", "1"] }), "recent")).not.toBeNull();
    expect(decodeCursor(encodeCursor({ ...good, k: ["19 Oct", "2020-01-01 00:01:00+00", "1"] }), "recent")).toBeNull();
    expect(decodeCursor(encodeCursor({ ...good, k: ["2026-10-19", null, "1"] }), "recent")).toBeNull();
    expect(decodeCursor(encodeCursor({ ...good, k: ["2026-10-19", "2020-01-01 00:01:00+00", "x"] }), "recent")).toBeNull();
  });
});

describe("fetchWatchedFacets", () => {
  it("lists the decades and genres present among the Owner's Watched films only", async () => {
    expect(await fetchWatchedFacets(db, OWNER)).toEqual({
      decades: [1980, 1990, 2000, 2010, 2020],
      genres: ["Comedy", "Drama", "Horror"],
    });
  });
});
