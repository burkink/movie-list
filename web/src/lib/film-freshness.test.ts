import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";
import { filmRow } from "@/lib/tmdb-map";

import { fetchOverdueFilms, refreshStaleFilms } from "./film-freshness";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const OWNER = "74071301";

async function film(id: number, age: string) {
  await pg.query("insert into films (tmdb_id, title, fetched_at) values ($1, $2, now() - $3::interval)", [id, `Old ${id}`, age]);
}
const rows = async (sql: string) => (await pg.query(sql)).rows;
const titles = async () => (await rows("select title from films order by tmdb_id")).map((r) => (r as { title: string }).title);
const tmdb = () => vi.fn(async (id: number) => filmRow({ id, title: `New ${id}`, overview: "New text" }, new Date()));

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.query("truncate films, user_films, dismissals, rec_batches, rec_items cascade");
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("refreshStaleFilms", () => {
  it("fetches only Films over 5 months old, and a second run finds nothing", async () => {
    await film(1, "5 months 1 day");
    await film(2, "4 months 25 days");
    await film(3, "7 months");
    const fetchFilm = tmdb();
    expect(await refreshStaleFilms(db, fetchFilm)).toEqual({ due: 2, updated: 2, gone: [], failed: 0 });
    expect(fetchFilm.mock.calls.flat().sort()).toEqual([1, 3]);
    expect(await titles()).toEqual(["New 1", "Old 2", "New 3"]);
    expect(await refreshStaleFilms(db, fetchFilm)).toEqual({ due: 0, updated: 0, gone: [], failed: 0 });
  });

  it("never changes the Owner's data", async () => {
    for (const id of [1, 2, 3]) await film(id, "6 months");
    await pg.query(
      `insert into user_films (user_id, tmdb_id, status, liked, watched_on, comment) values
       ($1, 1, 'watched', true, '2026-01-02', 'Loved it'), ($1, 2, 'watchlist', null, null, null)`,
      [OWNER],
    );
    await pg.query("insert into dismissals (user_id, tmdb_id, kind) values ($1, 3, 'never')", [OWNER]);
    await pg.query("insert into rec_batches (user_id, source) values ($1, 'als')", [OWNER]);
    await pg.query("insert into rec_items (batch_id, tmdb_id, rank) select id, 3, 1 from rec_batches");
    const owned = () =>
      Promise.all(["user_films", "dismissals", "rec_batches", "rec_items"].map((table) => rows(`select * from ${table} order by tmdb_id`.replace("rec_batches order by tmdb_id", "rec_batches"))));
    const before = await owned();
    expect((await refreshStaleFilms(db, tmdb())).updated).toBe(3);
    expect(await owned()).toEqual(before);
  });

  it("keeps and reports a Film TMDB no longer has", async () => {
    await film(1, "6 months");
    await film(2, "6 months");
    const fetchFilm = vi.fn(async (id: number) => (id === 1 ? null : filmRow({ id, title: `New ${id}` }, new Date())));
    expect(await refreshStaleFilms(db, fetchFilm)).toEqual({
      due: 2,
      updated: 1,
      gone: [{ tmdbId: 1, title: "Old 1" }],
      failed: 0,
    });
    expect(await titles()).toEqual(["Old 1", "New 2"]);
  });

  it("carries on after a failure, leaving that Film for the next run", async () => {
    for (const id of [1, 2, 3]) await film(id, "6 months");
    const fetchFilm = vi.fn(async (id: number) => {
      if (id === 2) throw new Error("TMDB /movie/2 answered 500.");
      return filmRow({ id, title: `New ${id}` }, new Date());
    });
    expect(await refreshStaleFilms(db, fetchFilm)).toMatchObject({ due: 3, updated: 2, failed: 1 });
    expect(await titles()).toEqual(["New 1", "Old 2", "New 3"]);
    expect(await refreshStaleFilms(db, tmdb())).toMatchObject({ due: 1, updated: 1, failed: 0 });
  });

  it("gives up when TMDB is down instead of trying every Film", async () => {
    for (let id = 1; id <= 40; id++) await film(id, "6 months");
    const fetchFilm = vi.fn(async () => Promise.reject(new Error("down")));
    const report = await refreshStaleFilms(db, fetchFilm, { perRun: 40, concurrency: 3, maxFailures: 10 });
    expect(report.updated).toBe(0);
    expect(report.failed).toBeGreaterThanOrEqual(10);
    expect(fetchFilm.mock.calls.length).toBeLessThanOrEqual(12);
  });

  it("takes the oldest first, up to its share, a few at a time", async () => {
    for (let id = 1; id <= 6; id++) await film(id, `${6 + id} months`);
    let running = 0;
    let most = 0;
    const seen: number[] = [];
    const fetchFilm = async (id: number) => {
      seen.push(id);
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return filmRow({ id, title: `New ${id}` }, new Date());
    };
    expect(await refreshStaleFilms(db, fetchFilm, { perRun: 4, concurrency: 2, maxFailures: 10 })).toMatchObject({ due: 6, updated: 4 });
    expect(seen).toEqual([6, 5, 4, 3]);
    expect(most).toBe(2);
  });
});

describe("fetchOverdueFilms", () => {
  it("lists only Films the daily run has missed for two weeks, oldest first", async () => {
    await film(1, "5 months 5 days");
    await film(2, "5 months 20 days");
    await film(3, "8 months");
    expect(await fetchOverdueFilms(db)).toEqual([
      { tmdbId: 3, title: "Old 3" },
      { tmdbId: 2, title: "Old 2" },
    ]);
  });
});
