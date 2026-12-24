import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";
import { filmRow } from "@/lib/tmdb-map";

import { buildRecRequest, type RecRequest, refreshForYou } from "./for-you-refresh";
import { fetchLatestBatch, storeBatch } from "./recs-mutations";
import { RefreshError } from "./row-refresh";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const OWNER = "74071301";
const MODEL = "ml-32m-2026-12-24-abc1234";

async function film(id: number, imdbId: string | null = null) {
  await pg.query("insert into films (tmdb_id, title, imdb_id) values ($1, $2, $3) on conflict do nothing", [
    id,
    `Film ${id}`,
    imdbId,
  ]);
}

async function owned(id: number, status: "watched" | "watchlist", liked: boolean | null, user = OWNER) {
  await pg.query("insert into user_films (user_id, tmdb_id, status, liked) values ($1, $2, $3, $4)", [user, id, status, liked]);
}

/** An API that recommends films first, first + 1, … that weren't excluded, best first. */
function fakeApi(first = 1000, n = 12) {
  return vi.fn(async (request: RecRequest) => {
    const out = new Set(request.exclude_tmdb_ids);
    const ids = Array.from({ length: 200 }, (_, i) => first + i).filter((id) => !out.has(id));
    return { modelVersion: MODEL, items: ids.slice(0, n).map((tmdbId, i) => ({ tmdbId, score: 1 - i / 100 })) };
  });
}
const tmdb = async (id: number) => filmRow({ id, title: `Rec ${id}`, poster_path: `/p${id}.jpg` }, new Date());

async function batches() {
  return (await pg.query<{ n: number }>("select count(*)::int n from rec_batches")).rows[0].n;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await film(1, "tt0000001");
  await film(2, "tt0000002");
  await film(3, "tt0000003");
  await film(4); // no IMDb ID
  await film(5, "nm0000005"); // not a title's ID
  for (const id of [6, 7, 8, 9, 10]) await film(id, `tt000000${id}`);
  await owned(1, "watched", true);
  await owned(2, "watched", false);
  await owned(3, "watched", null);
  await owned(4, "watched", true);
  await owned(5, "watched", true);
  await owned(6, "watchlist", null);
  await owned(10, "watched", true, "someone-else");
  await pg.query("insert into dismissals (user_id, tmdb_id, kind, until) values ($1, 7, 'snooze', now() + interval '1 day')", [OWNER]);
  await pg.query("insert into dismissals (user_id, tmdb_id, kind, until) values ($1, 8, 'snooze', now() - interval '1 day')", [OWNER]);
  await pg.query("insert into dismissals (user_id, tmdb_id, kind) values ($1, 9, 'never')", [OWNER]);
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.query("delete from rec_batches");
});

describe("buildRecRequest", () => {
  it("sends the Owner's Watched films with an IMDb ID and their verdicts", async () => {
    expect(await buildRecRequest(db, OWNER)).toEqual({
      watched: [
        { imdb_id: "tt0000001", liked: true },
        { imdb_id: "tt0000002", liked: false },
        { imdb_id: "tt0000003", liked: false },
      ],
      // Watched, Watchlist, the active Snooze and Not interested; not the expired Snooze (8).
      exclude_tmdb_ids: [1, 2, 3, 4, 5, 6, 7, 9],
      n: 12,
      pool_size: 100,
      temperature: 0.1,
    });
  });

  it("also excludes the last 3 For-you Batches, but not older ones or New releases", async () => {
    for (const id of [20, 21, 22, 23, 24]) await film(id);
    for (const id of [20, 21, 22, 23]) {
      await pg.query("update rec_batches set created_at = created_at - interval '1 hour'");
      await storeBatch(db, OWNER, "als", [{ tmdbId: id, score: 1 }], MODEL);
    }
    await storeBatch(db, OWNER, "tmdb_new", [{ tmdbId: 24, score: 1 }]);
    expect((await buildRecRequest(db, OWNER)).exclude_tmdb_ids).toEqual([1, 2, 3, 4, 5, 6, 7, 9, 21, 22, 23]);
  });
});

describe("refreshForYou", () => {
  it("stores the API's Films in its order with TMDB details and the model version", async () => {
    await film(1000); // details already stored
    const details = vi.fn(tmdb);
    const { fetched } = await refreshForYou(db, OWNER, { recommend: fakeApi(), film: details });
    expect(fetched).toEqual(Array.from({ length: 11 }, (_, i) => 1001 + i));
    expect(details).toHaveBeenCalledTimes(11);
    const row = await fetchLatestBatch(db, OWNER, "als");
    expect(row?.items.map((i) => i.tmdbId)).toEqual(Array.from({ length: 12 }, (_, i) => 1000 + i));
    expect(row?.items[1]).toEqual({ tmdbId: 1001, title: "Rec 1001", year: null, posterPath: "/p1001.jpg" });
    const { rows } = await pg.query("select source, model_version from rec_batches");
    expect(rows).toEqual([{ source: "als", model_version: MODEL }]);
  });

  it("never repeats a Film within three Refreshes, and keeps 20 Batches", async () => {
    const recent: number[][] = [];
    for (let i = 0; i < 22; i++) {
      await refreshForYou(db, OWNER, { recommend: fakeApi(1000), film: tmdb });
      const ids = (await fetchLatestBatch(db, OWNER, "als"))!.items.map((f) => f.tmdbId);
      for (const id of ids) expect(recent.slice(-3).flat()).not.toContain(id);
      recent.push(ids);
    }
    expect(await batches()).toBe(20);
  });

  it("keeps a Film without a poster", async () => {
    const plain = async (id: number) => filmRow({ id, title: `Plain ${id}` }, new Date());
    await refreshForYou(db, OWNER, { recommend: fakeApi(2000, 1), film: plain });
    expect((await fetchLatestBatch(db, OWNER, "als"))?.items).toEqual([
      { tmdbId: 2000, title: "Plain 2000", year: null, posterPath: null },
    ]);
  });

  it("leaves out only the Films TMDB has deleted", async () => {
    const gone = async (id: number) => (id === 3001 ? null : tmdb(id));
    const { fetched } = await refreshForYou(db, OWNER, { recommend: fakeApi(3000, 3), film: gone });
    expect(fetched).toEqual([3000, 3002]);
    expect((await fetchLatestBatch(db, OWNER, "als"))?.items.map((i) => i.tmdbId)).toEqual([3000, 3002]);
  });

  it("keeps the previous Batch when the API or TMDB fails, or nothing is left", async () => {
    await refreshForYou(db, OWNER, { recommend: fakeApi(), film: tmdb });
    const before = await fetchLatestBatch(db, OWNER, "als");
    const slow = async () => Promise.reject(new RefreshError("the recommendation service took too long"));
    await expect(refreshForYou(db, OWNER, { recommend: slow, film: tmdb })).rejects.toThrow(/took too long/);
    const down = async () => Promise.reject(new Error("TMDB down"));
    await expect(refreshForYou(db, OWNER, { recommend: fakeApi(4000), film: down })).rejects.toThrow(/TMDB down/);
    await expect(refreshForYou(db, OWNER, { recommend: fakeApi(4000, 0), film: tmdb })).rejects.toThrow(/no films left/);
    expect(await fetchLatestBatch(db, OWNER, "als")).toEqual(before);
    expect(await batches()).toBe(1);
  });

  it("doesn't call the API when there is nothing to learn from", async () => {
    const recommend = fakeApi();
    await expect(refreshForYou(db, "nobody", { recommend, film: tmdb })).rejects.toThrow(RefreshError);
    expect(recommend).not.toHaveBeenCalled();
  });
});
