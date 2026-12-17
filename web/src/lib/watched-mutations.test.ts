import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";
import { filmRow } from "@/lib/tmdb-map";

import {
  addWatched,
  fetchStatuses,
  fetchWatchedEntry,
  removeWatched,
  updateWatched,
  upsertFilm,
} from "./watched-mutations";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const OWNER = "74071301";
const NOW = new Date("2026-12-17T10:00:00Z");

const row = (id: number, title: string, imdb: string | null = null) =>
  filmRow({ id, title, imdb_id: imdb, release_date: "2025-06-27", genres: [{ name: "Drama" }] }, NOW);

async function userRows(tmdbId: number) {
  const { rows } = await pg.query<{ status: string; liked: boolean | null; comment: string | null }>(
    "select status, liked, comment from user_films where tmdb_id = $1",
    [tmdbId],
  );
  return rows;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  for (const r of [row(1, "One", "tt1"), row(2, "Two"), row(3, "Three"), row(4, "Four")]) await upsertFilm(db, r);
  await pg.query("insert into user_films (user_id, tmdb_id, status) values ($1, 3, 'watchlist')", [OWNER]);
  await pg.query("insert into user_films (user_id, tmdb_id, status, liked) values ('someone-else', 4, 'watched', true)");
});

afterAll(async () => {
  await pg.close();
});

describe("upsertFilm", () => {
  it("refreshes details on a second upsert", async () => {
    await upsertFilm(db, { ...row(1, "One (restored)", "tt1"), runtime: 120 });
    const { rows } = await pg.query<{ title: string; runtime: number }>("select title, runtime from films where tmdb_id = 1");
    expect(rows).toEqual([{ title: "One (restored)", runtime: 120 }]);
  });

  it("drops a clashing IMDb ID instead of failing", async () => {
    await upsertFilm(db, row(5, "Five", "tt1"));
    const { rows } = await pg.query<{ imdb_id: string | null }>("select imdb_id from films where tmdb_id = 5");
    expect(rows).toEqual([{ imdb_id: null }]);
  });
});

describe("addWatched", () => {
  it("adds a Film once and reports a second add as existing, without changing it", async () => {
    expect(await addWatched(db, OWNER, 1, { liked: true, watchedOn: "2026-12-17", comment: "First" })).toBe("added");
    expect(await addWatched(db, OWNER, 1, { liked: false, watchedOn: null, comment: "Second" })).toBe("exists");
    expect(await userRows(1)).toEqual([{ status: "watched", liked: true, comment: "First" }]);
  });

  it("flips a Watchlist film to watched in place", async () => {
    expect(await addWatched(db, OWNER, 3, { liked: false, watchedOn: "2026-12-01", comment: null })).toBe("added");
    expect(await userRows(3)).toEqual([{ status: "watched", liked: false, comment: null }]);
  });

  it("keeps each user's rows apart", async () => {
    expect(await addWatched(db, OWNER, 4, { liked: false, watchedOn: null, comment: null })).toBe("added");
    expect(await userRows(4)).toHaveLength(2);
  });
});

describe("updateWatched, removeWatched and fetchWatchedEntry", () => {
  it("edits only Watched films", async () => {
    expect(await updateWatched(db, OWNER, 1, { liked: false, watchedOn: null, comment: "Changed my mind" })).toBe(true);
    expect(await fetchWatchedEntry(db, OWNER, 1)).toMatchObject({
      tmdbId: 1,
      title: "One (restored)",
      liked: false,
      watchedOn: null,
      comment: "Changed my mind",
    });
    expect(await updateWatched(db, OWNER, 2, { liked: true, watchedOn: null, comment: null })).toBe(false);
    expect(await fetchWatchedEntry(db, OWNER, 2)).toBeNull();
  });

  it("removes a Watched film but keeps its details, and not another user's row", async () => {
    expect(await removeWatched(db, OWNER, 4)).toBe(true);
    expect(await removeWatched(db, OWNER, 4)).toBe(false);
    expect(await userRows(4)).toEqual([{ status: "watched", liked: true, comment: null }]);
    const { rows } = await pg.query("select 1 from films where tmdb_id = 4");
    expect(rows).toHaveLength(1);
  });
});

describe("fetchStatuses", () => {
  it("returns the Owner's status per Film", async () => {
    await pg.query("insert into user_films (user_id, tmdb_id, status) values ($1, 2, 'watchlist')", [OWNER]);
    const statuses = await fetchStatuses(db, OWNER, [1, 2, 4, 99]);
    expect(Object.fromEntries(statuses)).toEqual({
      1: { status: "watched", liked: false },
      2: { status: "watchlist", liked: null },
    });
    expect((await fetchStatuses(db, OWNER, [])).size).toBe(0);
  });
});
