import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";
import { seededRandom } from "@/lib/new-releases";
import { filmRow } from "@/lib/tmdb-map";

import { type NewReleasesTmdb, refreshNewReleases } from "./new-releases-refresh";
import {
  fetchExclusions,
  fetchLatestBatch,
  fetchSeeds,
  filmsNeedingDetails,
  pruneBatches,
  storeBatch,
} from "./recs-mutations";
import { RefreshError, settleAll } from "./row-refresh";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const OWNER = "74071301";

async function q<T>(text: string, params: unknown[] = []) {
  return (await pg.query<T>(text, params)).rows;
}

async function film(id: number, year = 2025, fetchedAt = "now()") {
  await pg.query(
    `insert into films (tmdb_id, title, year, fetched_at) values ($1, $2, $3, ${fetchedAt}) on conflict do nothing`,
    [id, `Film ${id}`, year],
  );
}

async function watched(id: number, liked: boolean, watchedOn: string | null, user = OWNER) {
  await film(id, 2000);
  await pg.query("insert into user_films (user_id, tmdb_id, status, liked, watched_on) values ($1, $2, 'watched', $3, $4)", [
    user,
    id,
    liked,
    watchedOn,
  ]);
}

/** TMDB recommends films 100+ for every seed; release years and votes come from the id. */
function fakeTmdb(candidates: number[], failSeeds: number[] = []): NewReleasesTmdb & { detailCalls: number[] } {
  const detailCalls: number[] = [];
  return {
    detailCalls,
    recommendations: vi.fn(async (seed: number) => {
      if (failSeeds.includes(seed)) throw new Error(`TMDB down for ${seed}`);
      return candidates.map((id) => ({
        id,
        title: `New ${id}`,
        release_date: id % 10 === 9 ? "2019-01-01" : "2025-03-01", // ids ending in 9 are too old
        vote_average: 5 + (id % 7),
      }));
    }),
    film: async (id: number) => {
      detailCalls.push(id);
      return filmRow({ id, title: `New ${id}`, release_date: "2025-03-01", poster_path: `/p${id}.jpg` }, new Date());
    },
  };
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
});

afterAll(async () => {
  await pg.close();
});

describe("settleAll", () => {
  it("runs everything with a concurrency limit and keeps the order", async () => {
    let running = 0;
    let peak = 0;
    const results = await settleAll([1, 2, 3, 4, 5], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      if (n === 3) throw new Error("three");
      return n * 10;
    });
    expect(peak).toBe(2);
    expect(results.map((r) => (r.status === "fulfilled" ? r.value : "x"))).toEqual([10, 20, "x", 40, 50]);
  });
});

describe("seeds and exclusions", () => {
  beforeAll(async () => {
    await watched(1, true, "2026-12-01");
    await watched(2, true, null);
    await watched(3, false, "2026-12-10");
    await watched(4, true, "2026-12-15");
    await watched(5, true, "2026-11-01");
    await watched(6, true, "2026-12-20", "someone-else");
    for (const id of [10, 11, 12, 13, 14]) await film(id);
    await pg.query("insert into user_films (user_id, tmdb_id, status) values ($1, 10, 'watchlist')", [OWNER]);
    await pg.query("insert into dismissals (user_id, tmdb_id, kind, until) values ($1, 11, 'snooze', now() + interval '1 day')", [
      OWNER,
    ]);
    await pg.query("insert into dismissals (user_id, tmdb_id, kind, until) values ($1, 12, 'snooze', now() - interval '1 day')", [
      OWNER,
    ]);
    await pg.query("insert into dismissals (user_id, tmdb_id, kind) values ($1, 13, 'never')", [OWNER]);
  });

  it("seeds with the Owner's most recent Liked films, undated ones last", async () => {
    expect(await fetchSeeds(db, OWNER, 30)).toEqual([4, 1, 5, 2]);
    expect(await fetchSeeds(db, OWNER, 2)).toEqual([4, 1]);
  });

  it("excludes Watched films, the Watchlist, active Snoozes and Not interested, but not expired Snoozes", async () => {
    const { excluded, recentlyShown } = await fetchExclusions(db, OWNER, "tmdb_new", 3);
    expect([...excluded].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 10, 11, 13]);
    expect(recentlyShown.size).toBe(0);
  });

  it("treats only the last 3 Batches of the same source as recently shown", async () => {
    for (const id of [20, 21, 22, 23, 24]) await film(id);
    await storeBatch(db, OWNER, "tmdb_new", [{ tmdbId: 20, score: 1 }]);
    for (const id of [21, 22, 23]) {
      await pg.query("update rec_batches set created_at = created_at - interval '1 hour'");
      await storeBatch(db, OWNER, "tmdb_new", [{ tmdbId: id, score: 1 }]);
    }
    await storeBatch(db, OWNER, "als", [{ tmdbId: 24, score: 1 }], "ml-32m-test");
    const { recentlyShown } = await fetchExclusions(db, OWNER, "tmdb_new", 3);
    expect([...recentlyShown].sort()).toEqual([21, 22, 23]);
    await pg.query("delete from rec_batches");
  });

  it("needs details only for Films that are missing or older than 5 months", async () => {
    await film(30, 2025, "now() - interval '6 months'");
    await film(31, 2025, "now() - interval '1 month'");
    expect(await filmsNeedingDetails(db, [30, 31, 32])).toEqual([30, 32]);
    expect(await filmsNeedingDetails(db, [])).toEqual([]);
  });
});

describe("storeBatch, fetchLatestBatch and pruneBatches", () => {
  beforeEach(async () => {
    await pg.query("delete from rec_batches");
  });

  it("stores a Batch with ranked items and reads the latest back, best first", async () => {
    await storeBatch(db, OWNER, "tmdb_new", [{ tmdbId: 20, score: 1 }]);
    const id = await storeBatch(db, OWNER, "tmdb_new", [
      { tmdbId: 22, score: 9.5 },
      { tmdbId: 21, score: 7 },
    ]);
    expect(await q("select tmdb_id, rank, score from rec_items where batch_id = $1 order by rank", [id])).toEqual([
      { tmdb_id: 22, rank: 1, score: 9.5 },
      { tmdb_id: 21, rank: 2, score: 7 },
    ]);
    const latest = await fetchLatestBatch(db, OWNER, "tmdb_new");
    expect(latest?.items).toEqual([
      { tmdbId: 22, title: "Film 22", year: 2025, posterPath: null },
      { tmdbId: 21, title: "Film 21", year: 2025, posterPath: null },
    ]);
    expect(Date.parse(latest!.createdAt)).not.toBeNaN();
    expect(await fetchLatestBatch(db, OWNER, "als")).toBeNull();
  });

  it("stores nothing when an item can't be stored", async () => {
    await expect(storeBatch(db, OWNER, "tmdb_new", [{ tmdbId: 999_999, score: 1 }])).rejects.toThrow();
    await expect(storeBatch(db, OWNER, "tmdb_new", [])).rejects.toThrow();
    expect(await q("select id from rec_batches")).toEqual([]);
  });

  it("keeps the newest 20 Batches per source and user, with their items", async () => {
    for (let i = 0; i < 23; i++) await storeBatch(db, OWNER, "tmdb_new", [{ tmdbId: 20, score: i }]);
    await storeBatch(db, OWNER, "als", [{ tmdbId: 20, score: 1 }]);
    await storeBatch(db, "someone-else", "tmdb_new", [{ tmdbId: 20, score: 1 }]);
    await pruneBatches(db, OWNER, "tmdb_new");
    const counts = await q<{ user_id: string; source: string; n: number }>(
      "select user_id, source::text, count(*)::int n from rec_batches group by 1, 2 order by 1, 2",
    );
    expect(counts).toEqual([
      { user_id: OWNER, source: "als", n: 1 },
      { user_id: OWNER, source: "tmdb_new", n: 20 },
      { user_id: "someone-else", source: "tmdb_new", n: 1 },
    ]);
    const scores = await q<{ score: number }>(
      "select min(score) score from rec_items join rec_batches b on b.id = batch_id where b.user_id = $1 and b.source = 'tmdb_new'",
      [OWNER],
    );
    expect(scores).toEqual([{ score: 3 }]); // the three oldest (0, 1, 2) are gone
  });
});

describe("refreshNewReleases", () => {
  const candidates = Array.from({ length: 60 }, (_, i) => 100 + i); // 54 are 2024+

  beforeEach(async () => {
    await pg.query("delete from rec_batches");
  });

  it("stores 12 new releases, fetching details only for Films it doesn't know", async () => {
    await film(100, 2025); // fresh details already stored
    const tmdb = fakeTmdb(candidates);
    const { tmdbIds, fetched } = await refreshNewReleases(db, OWNER, tmdb, seededRandom(1));
    expect(tmdbIds).toHaveLength(12);
    expect(tmdbIds.some((id) => id % 10 === 9)).toBe(false);
    expect(tmdb.recommendations).toHaveBeenCalledTimes(4); // one per seed
    expect(fetched).toEqual(tmdbIds.filter((id) => id !== 100));
    expect(tmdb.detailCalls.sort()).toEqual([...fetched].sort());
    const latest = await fetchLatestBatch(db, OWNER, "tmdb_new");
    expect(latest?.items.map((i) => i.tmdbId)).toEqual(tmdbIds);
  });

  it("is deterministic for a fixed seed", async () => {
    const a = await refreshNewReleases(db, OWNER, fakeTmdb(candidates), seededRandom(9));
    await pg.query("delete from rec_batches");
    const b = await refreshNewReleases(db, OWNER, fakeTmdb(candidates), seededRandom(9));
    expect(b.tmdbIds).toEqual(a.tmdbIds);
  });

  it("leaves out films shown in the last 3 Batches while there are enough others", async () => {
    const shown = new Set<number>();
    for (let i = 0; i < 3; i++) {
      const { tmdbIds } = await refreshNewReleases(db, OWNER, fakeTmdb(candidates), seededRandom(i));
      for (const id of tmdbIds) {
        expect(shown.has(id)).toBe(false);
        shown.add(id);
      }
    }
  });

  it("fills the row from recently shown films when the pool is small", async () => {
    const few = [100, 101, 102, 103, 104, 105, 106, 107, 108, 110, 111, 112, 113, 114]; // 14 films
    const first = await refreshNewReleases(db, OWNER, fakeTmdb(few), seededRandom(1));
    const second = await refreshNewReleases(db, OWNER, fakeTmdb(few), seededRandom(2));
    expect(first.tmdbIds).toHaveLength(12);
    expect(second.tmdbIds).toHaveLength(12);
    const fresh = second.tmdbIds.filter((id) => !first.tmdbIds.includes(id));
    expect(fresh.sort()).toEqual(few.filter((id) => !first.tmdbIds.includes(id)).sort());
  });

  it("survives a failing seed, but fails and keeps the previous Batch when TMDB fails entirely", async () => {
    const seeds = await fetchSeeds(db, OWNER, 30);
    await refreshNewReleases(db, OWNER, fakeTmdb(candidates, [seeds[0]]), seededRandom(1));
    const before = await fetchLatestBatch(db, OWNER, "tmdb_new");
    await expect(refreshNewReleases(db, OWNER, fakeTmdb(candidates, seeds), seededRandom(2))).rejects.toThrow(/TMDB down/);
    expect(await fetchLatestBatch(db, OWNER, "tmdb_new")).toEqual(before);
  });

  it("explains when nothing is left, without storing a Batch", async () => {
    await expect(refreshNewReleases(db, OWNER, fakeTmdb([109, 1, 10]), seededRandom(1))).rejects.toThrow(RefreshError);
    await expect(refreshNewReleases(db, "nobody", fakeTmdb(candidates), seededRandom(1))).rejects.toThrow(/no Liked Watched films/);
    expect(await fetchLatestBatch(db, OWNER, "tmdb_new")).toBeNull();
  });
});
