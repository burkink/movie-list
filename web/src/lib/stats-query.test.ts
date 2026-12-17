import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";

import { countBefore, fetchStats, fillMonths } from "./stats-query";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const OWNER = "74071301";

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await pg.exec(`
    insert into films (tmdb_id, title, year, genres, directors) values
      (1, 'A', 1999, '{Drama,Crime}', '{Ann Lee}'),
      (2, 'B', 1994, '{Drama}', '{Ann Lee,Bo Park}'),
      (3, 'C', 2004, '{Comedy}', '{Bo Park}'),
      (4, 'D', null, '{Drama}', '{Cy Diaz}'),
      (5, 'E', 2021, '{}', '{}'),
      (6, 'F', 2022, '{Drama}', '{Ann Lee}'),
      (7, 'G', 2023, '{Horror}', '{Ann Lee}'),
      (8, 'H', null, '{}', '{}');
  `);
  await pg.query(
    `insert into user_films (user_id, tmdb_id, status, liked, watched_on) values
      ($1, 1, 'watched', true, '2025-04-03'),
      ($1, 8, 'watched', true, '2019-12-24'),
      ($1, 2, 'watched', false, '2025-04-20'),
      ($1, 3, 'watched', true, '2025-06-01'),
      ($1, 4, 'watched', null, null),
      ($1, 5, 'watched', true, null),
      ($1, 6, 'watchlist', null, null),
      ('someone-else', 7, 'watched', true, '2025-05-01')`,
    [OWNER],
  );
});

afterAll(async () => {
  await pg.close();
});

describe("fetchStats", () => {
  it("counts Watched films per month from April 2025, filling empty months through the given month", async () => {
    const { months, earlier } = await fetchStats(db, OWNER, "2025-07");
    expect(earlier).toBe(1); // the 2019 date is counted but not charted
    expect(months).toEqual([
      { month: "2025-04", films: 2, liked: 1 },
      { month: "2025-05", films: 0, liked: 0 }, // another user's film does not count
      { month: "2025-06", films: 1, liked: 1 },
      { month: "2025-07", films: 0, liked: 0 },
    ]);
  });

  it("counts genres with the Liked share, ranked, Watched films only", async () => {
    const { genres } = await fetchStats(db, OWNER, "2025-06");
    expect(genres).toEqual([
      { label: "Drama", films: 3, liked: 1 }, // the Watchlist Drama does not count
      { label: "Comedy", films: 1, liked: 1 },
      { label: "Crime", films: 1, liked: 1 },
    ]);
  });

  it("counts release decades in order, skipping films without a year", async () => {
    const { decades } = await fetchStats(db, OWNER, "2025-06");
    expect(decades).toEqual([
      { label: "1990s", films: 2, liked: 1 },
      { label: "2000s", films: 1, liked: 1 },
      { label: "2020s", films: 1, liked: 1 },
    ]);
  });

  it("ranks directors by films, then Liked, then name", async () => {
    const { directors } = await fetchStats(db, OWNER, "2025-06");
    expect(directors).toEqual([
      { label: "Ann Lee", films: 2, liked: 1 },
      { label: "Bo Park", films: 2, liked: 1 },
      { label: "Cy Diaz", films: 1, liked: 0 },
    ]);
  });

  it("returns nothing for a user with no Watched films", async () => {
    expect(await fetchStats(db, "nobody", "2025-06")).toEqual({
      months: [],
      earlier: 0,
      genres: [],
      decades: [],
      directors: [],
    });
  });
});

describe("fillMonths", () => {
  it("starts at the given month, leaving earlier data to countBefore", () => {
    const rows = [
      { month: "2019-12", films: 1, liked: 1 },
      { month: "2025-03", films: 2, liked: 0 },
      { month: "2025-05", films: 4, liked: 1 },
    ];
    expect(fillMonths(rows, "2025-04", "2025-05")).toEqual([
      { month: "2025-04", films: 0, liked: 0 },
      { month: "2025-05", films: 4, liked: 1 },
    ]);
    expect(countBefore(rows, "2025-04")).toBe(3);
  });

  it("is empty when nothing is dated in the window", () => {
    expect(fillMonths([{ month: "2019-12", films: 1, liked: 0 }], "2025-04", "2025-06")).toEqual([]);
  });

  it("crosses year boundaries and extends past the data when asked", () => {
    expect(fillMonths([{ month: "2025-11", films: 3, liked: 1 }], "2025-11", "2026-02").map((m) => m.month)).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
  });

  it("never cuts off data later than the given month", () => {
    const rows = [
      { month: "2025-04", films: 1, liked: 0 },
      { month: "2025-05", films: 2, liked: 2 },
    ];
    expect(fillMonths(rows, "2025-04", "2025-01")).toEqual(rows);
  });
});
