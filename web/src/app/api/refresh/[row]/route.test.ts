import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";
import { RefreshError } from "@/lib/row-refresh";
import { filmRow } from "@/lib/tmdb-map";

const OWNER = "74071301";
const pg = new PGlite();
const testDb = drizzle(pg, { schema });

const requireOwner = vi.fn();
const revalidateTag = vi.fn();
const movieRecommendations = vi.fn();
const findFilmRow = vi.fn();
const requestRecommendations = vi.fn();

class NotOwnerError extends Error {}
class TmdbError extends Error {}

vi.mock("next/cache", () => ({ revalidateTag }));
vi.mock("@/db", () => ({ db: () => testDb }));
vi.mock("@/lib/require-owner", () => ({ requireOwner, NotOwnerError }));
vi.mock("@/lib/rec-api", () => ({ requestRecommendations }));
vi.mock("@/lib/tmdb", () => ({ movieRecommendations, findFilmRow, TmdbError }));

const { POST } = await import("./route");

function post(row: string, headers: Record<string, string> = {}) {
  return POST(new Request(`http://localhost/api/refresh/${row}`, { method: "POST", headers }), {
    params: Promise.resolve({ row }),
  });
}
async function batches(source: string) {
  const { rows } = await pg.query<{ n: number }>("select count(*)::int n from rec_batches where source::text = $1", [source]);
  return rows[0].n;
}

const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "./drizzle" });
  await pg.query("insert into films (tmdb_id, title, imdb_id) values (1, 'Seed', 'tt0000001')");
  await pg.query("insert into user_films (user_id, tmdb_id, status, liked) values ($1, 1, 'watched', true)", [OWNER]);
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.query("delete from rec_batches");
  await pg.query("delete from films where tmdb_id <> 1");
  vi.stubEnv("OWNER_GITHUB_ID", OWNER);
  vi.spyOn(console, "error").mockImplementation(() => {});
  requireOwner.mockReset().mockResolvedValue({ user: { githubId: OWNER } });
  revalidateTag.mockReset();
  movieRecommendations
    .mockReset()
    .mockResolvedValue(range(500, 20).map((id) => ({ id, title: `New ${id}`, release_date: "2025-06-01", vote_average: 7 })));
  findFilmRow.mockReset().mockImplementation(async (id: number) => filmRow({ id, title: `Film ${id}` }, new Date()));
  requestRecommendations
    .mockReset()
    .mockResolvedValue({ modelVersion: "ml-32m-test", items: range(100, 12).map((tmdbId, i) => ({ tmdbId, score: 1 - i / 100 })) });
});

describe("POST /api/refresh/[row]", () => {
  it("refuses a Visitor and another site before calling anything", async () => {
    expect((await post("for-you", { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(requireOwner).not.toHaveBeenCalled();
    requireOwner.mockRejectedValue(new NotOwnerError());
    for (const row of ["for-you", "new-releases"]) {
      const res = await post(row, { "sec-fetch-site": "same-origin" });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ ok: false, reason: "only the Owner can do this" });
    }
    expect(requestRecommendations).not.toHaveBeenCalled();
    expect(movieRecommendations).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("knows only the two rows", async () => {
    expect((await post("everything")).status).toBe(404);
    expect((await post("constructor")).status).toBe(404);
  });

  it("stores and returns a new For-you row, and expires the cached pages", async () => {
    const outcome = await (await post("for-you")).json();
    expect(outcome.ok).toBe(true);
    expect(outcome.row.items.map((i: { tmdbId: number }) => i.tmdbId)).toEqual(range(100, 12));
    expect(requestRecommendations).toHaveBeenCalledWith(
      expect.objectContaining({ watched: [{ imdb_id: "tt0000001", liked: true }], exclude_tmdb_ids: [1] }),
    );
    expect(revalidateTag.mock.calls[0]).toEqual(["recs", { expire: 0 }]);
    expect(revalidateTag).toHaveBeenCalledWith("film-100", { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledTimes(13);
    expect([await batches("als"), await batches("tmdb_new")]).toEqual([1, 0]);
  });

  it("refreshes New releases without the recommendations API", async () => {
    const outcome = await (await post("new-releases")).json();
    expect(outcome).toMatchObject({ ok: true });
    expect(outcome.row.items).toHaveLength(12);
    expect(requestRecommendations).not.toHaveBeenCalled();
    expect([await batches("als"), await batches("tmdb_new")]).toEqual([0, 1]);
  });

  it("keeps each row's failure to itself when both run at once", async () => {
    await post("for-you");
    revalidateTag.mockClear();
    requestRecommendations.mockRejectedValue(new RefreshError("the recommendation service took too long"));
    const [forYou, newReleases] = await Promise.all([post("for-you"), post("new-releases")]);
    expect(await forYou.json()).toEqual({ ok: false, reason: "the recommendation service took too long" });
    expect(await newReleases.json()).toMatchObject({ ok: true });
    expect([await batches("als"), await batches("tmdb_new")]).toEqual([1, 1]);

    requestRecommendations.mockResolvedValue({ modelVersion: "v", items: [{ tmdbId: 300, score: 1 }] });
    movieRecommendations.mockRejectedValue(new TmdbError("TMDB answered 503."));
    const [again, failed] = await Promise.all([post("for-you"), post("new-releases")]);
    expect(await again.json()).toMatchObject({ ok: true });
    expect(await failed.json()).toEqual({ ok: false, reason: "TMDB didn't answer" });
    expect([await batches("als"), await batches("tmdb_new")]).toEqual([2, 1]);
  });

  it("doesn't leak an unexpected error or touch the cache", async () => {
    requestRecommendations.mockRejectedValue(new Error("password=hunter2"));
    expect(await (await post("for-you")).json()).toEqual({ ok: false, reason: "something went wrong" });
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
