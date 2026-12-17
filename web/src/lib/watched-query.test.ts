import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";

import { decodeCursor, encodeCursor, fetchWatchedPage } from "./watched-query";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const OWNER = "74071301";

// 14 watched films: some dated (with a shared date), most undated, two with identical
// creation times, plus rows that must never appear (another user, a Watchlist film).
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  const ids = Array.from({ length: 17 }, (_, i) => i + 1);
  await pg.exec(
    `insert into films (tmdb_id, title, year, poster_path) values ${ids.map((i) => `(${i}, 'Film ${i}', ${1990 + i}, ${i % 3 ? `'/p${i}.jpg'` : "null"})`).join(",")}`,
  );
  const watched = [
    [1, "2026-10-19", "2020-01-01 00:01:00+00", true],
    [2, "2026-10-19", "2020-01-01 00:02:00+00", false],
    [3, "2026-10-19", "2020-01-01 00:02:00+00", true],
    [4, "2025-05-02", "2020-01-01 00:04:00+00", null],
    [5, null, "2020-01-01 00:05:00.123456+00", true],
    ...[6, 7, 8, 9, 10, 11, 12, 13].map((i) => [i, null, `2020-01-01 00:0${i % 10}:00+00`, false]),
    [14, null, "2020-01-01 00:05:00.123456+00", false],
  ] as const;
  for (const [id, date, created, liked] of watched) {
    await pg.query(
      `insert into user_films (user_id, tmdb_id, status, liked, watched_on, comment, created_at) values ($1, $2, 'watched', $3, $4, 'secret', $5)`,
      [OWNER, id, liked, date, created],
    );
  }
  await pg.query(`insert into user_films (user_id, tmdb_id, status) values ($1, 15, 'watchlist')`, [OWNER]);
  await pg.query(`insert into user_films (user_id, tmdb_id, status, liked) values ('someone-else', 16, 'watched', true)`);
});

afterAll(async () => {
  await pg.close();
});

async function allPages(limit: number) {
  const seen: number[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 50; i++) {
    const page = await fetchWatchedPage(db, OWNER, cursor, limit);
    seen.push(...page.items.map((f) => f.tmdbId));
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return seen;
}

describe("fetchWatchedPage", () => {
  it("orders by watch date (undated last), then creation time, then TMDB id", async () => {
    const { items, nextCursor } = await fetchWatchedPage(db, OWNER, null, 100);
    expect(items.map((f) => f.tmdbId)).toEqual([3, 2, 1, 4, 9, 8, 7, 6, 14, 5, 13, 12, 11, 10]);
    expect(nextCursor).toBeNull();
  });

  it("pages through every film exactly once, at any page size", async () => {
    const full = (await fetchWatchedPage(db, OWNER, null, 100)).items.map((f) => f.tmdbId);
    for (const size of [1, 2, 3, 5, 13, 14]) {
      expect(await allPages(size)).toEqual(full);
    }
  });

  it("returns only public fields and never another user's or Watchlist rows", async () => {
    const { items } = await fetchWatchedPage(db, OWNER, null, 100);
    expect(Object.keys(items[0]).sort()).toEqual(["liked", "posterPath", "title", "tmdbId", "year"]);
    expect(JSON.stringify(items)).not.toContain("secret");
    expect(items.map((f) => f.tmdbId)).not.toContain(15);
    expect(items.map((f) => f.tmdbId)).not.toContain(16);
    expect(items.find((f) => f.tmdbId === 4)?.liked).toBe(false);
  });

  it("treats a malformed cursor as the first page", async () => {
    const first = await fetchWatchedPage(db, OWNER, null, 3);
    expect(await fetchWatchedPage(db, OWNER, "not-a-cursor", 3)).toEqual(first);
    expect(decodeCursor(encodeCursor({ w: "2026-10-19", c: "2020-01-01 00:01:00+00", t: 1 }))).toEqual({
      w: "2026-10-19",
      c: "2020-01-01 00:01:00+00",
      t: 1,
    });
    expect(decodeCursor(Buffer.from('{"w":"x","c":"y","t":1}').toString("base64url"))).toBeNull();
  });
});
