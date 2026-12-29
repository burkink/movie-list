// Applies the real migrations in drizzle/ to an in-memory Postgres (PGlite),
// so the schema is checked from a clean state on every CI run without Neon.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const pg = new PGlite();

beforeAll(async () => {
  await migrate(drizzle(pg), { migrationsFolder: "./drizzle" });
  await pg.exec(`insert into films (tmdb_id, title) values (1, 'A Film')`);
});

afterAll(async () => {
  await pg.close();
});

describe("migrations", () => {
  it("create the app tables from spec §6.1 and Better Auth's tables", async () => {
    const { rows } = await pg.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`,
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      "account",
      "dismissals",
      "films",
      "plot_examples",
      "plot_search_usage",
      "rec_batches",
      "rec_items",
      "session",
      "user",
      "user_films",
      "verification",
    ]);
  });

  it("create the 03 Stats views from spec §6.3", async () => {
    const { rows } = await pg.query<{ table_name: string }>(
      `select table_name from information_schema.views where table_schema = 'public' order by table_name`,
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      "stats_decades",
      "stats_directors",
      "stats_genres",
      "stats_watched_per_month",
    ]);
  });

  it("default array columns to empty", async () => {
    const { rows } = await pg.query<{ genres: string[] }>(`select genres from films where tmdb_id = 1`);
    expect(rows[0].genres).toEqual([]);
  });

  it("reject a Watchlist row with a Liked verdict", async () => {
    await expect(
      pg.query(`insert into user_films (user_id, tmdb_id, status, liked) values ('o', 1, 'watchlist', true)`),
    ).rejects.toThrow(/user_films_watchlist_has_no_verdict/);
  });

  it("let a Watchlist film flip to watched in place", async () => {
    await pg.query(`insert into user_films (user_id, tmdb_id, status) values ('o', 1, 'watchlist')`);
    await pg.query(
      `update user_films set status = 'watched', liked = true, watched_on = '2026-12-01' where user_id = 'o' and tmdb_id = 1`,
    );
    const { rows } = await pg.query<{ status: string }>(`select status from user_films where tmdb_id = 1`);
    expect(rows[0].status).toBe("watched");
  });

  it("require an until date for a Snooze and forbid one for Not interested", async () => {
    await expect(
      pg.query(`insert into dismissals (user_id, tmdb_id, kind) values ('o', 1, 'snooze')`),
    ).rejects.toThrow(/dismissals_snooze_has_until/);
    await expect(
      pg.query(`insert into dismissals (user_id, tmdb_id, kind, until) values ('o', 1, 'never', now())`),
    ).rejects.toThrow(/dismissals_snooze_has_until/);
  });

  it("delete a Batch's items with the Batch", async () => {
    const { rows } = await pg.query<{ id: number }>(
      `insert into rec_batches (user_id, source) values ('o', 'tmdb_new') returning id`,
    );
    await pg.query(`insert into rec_items (batch_id, tmdb_id, rank) values ($1, 1, 1)`, [rows[0].id]);
    await pg.query(`delete from rec_batches where id = $1`, [rows[0].id]);
    const left = await pg.query(`select 1 from rec_items`);
    expect(left.rows).toHaveLength(0);
  });
});
