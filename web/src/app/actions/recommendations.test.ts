import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";
import { filmRow } from "@/lib/tmdb-map";

const OWNER = "74071301";
const pg = new PGlite();
const testDb = drizzle(pg, { schema });

const requireOwner = vi.fn();
const updateTag = vi.fn();
const movieRecommendations = vi.fn();
const fetchFilmRow = vi.fn();

class NotOwnerError extends Error {
  constructor() {
    super("Only the Owner can do this.");
  }
}
class TmdbError extends Error {}

vi.mock("next/cache", () => ({ updateTag }));
vi.mock("@/db", () => ({ db: () => testDb }));
vi.mock("@/lib/require-owner", () => ({ requireOwner, NotOwnerError }));
vi.mock("@/lib/tmdb", () => ({ movieRecommendations, fetchFilmRow, TmdbError }));

const { refreshRecommendations } = await import("./recommendations");

const recs = Array.from({ length: 20 }, (_, i) => ({
  id: 500 + i,
  title: `New ${500 + i}`,
  release_date: "2025-06-01",
  vote_average: 6 + (i % 4),
}));

async function batches() {
  const { rows } = await pg.query<{ n: number }>("select count(*)::int n from rec_batches");
  return rows[0].n;
}

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "./drizzle" });
  await pg.query("insert into films (tmdb_id, title) values (1, 'Seed')");
  await pg.query("insert into user_films (user_id, tmdb_id, status, liked) values ($1, 1, 'watched', true)", [OWNER]);
});

afterAll(async () => {
  await pg.close();
});

beforeEach(() => {
  vi.stubEnv("OWNER_GITHUB_ID", OWNER);
  requireOwner.mockReset().mockResolvedValue({ user: { githubId: OWNER } });
  updateTag.mockReset();
  movieRecommendations.mockReset().mockResolvedValue(recs);
  fetchFilmRow.mockReset().mockImplementation(async (id: number) => filmRow({ id, title: `New ${id}` }, new Date()));
});

describe("refreshRecommendations", () => {
  it("refuses a Visitor before touching TMDB or the database", async () => {
    requireOwner.mockRejectedValue(new NotOwnerError());
    expect(await refreshRecommendations()).toEqual({ ok: false, error: "Only the Owner can do this." });
    expect(movieRecommendations).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
    expect(await batches()).toBe(0);
  });

  it("stores a New-releases Batch and updates the row and the new films' pages", async () => {
    expect(await refreshRecommendations()).toEqual({ ok: true, value: { newReleases: { ok: true, count: 12 } } });
    expect(movieRecommendations).toHaveBeenCalledWith(1);
    expect(fetchFilmRow).toHaveBeenCalledTimes(12);
    const tags = updateTag.mock.calls.flat();
    expect(tags[0]).toBe("recs");
    expect(tags.filter((t) => t.startsWith("film-"))).toHaveLength(12);
    expect(await batches()).toBe(1);
  });

  it("keeps the previous Batch and explains when TMDB fails", async () => {
    movieRecommendations.mockRejectedValue(new TmdbError("TMDB /movie/1/recommendations answered 503."));
    expect(await refreshRecommendations()).toEqual({
      ok: true,
      value: {
        newReleases: { ok: false, reason: "TMDB didn't answer" },
      },
    });
    expect(updateTag).not.toHaveBeenCalled();
    expect(await batches()).toBe(1);
  });

  it("says so when TMDB has nothing new for the Owner's likes", async () => {
    movieRecommendations.mockResolvedValue([{ id: 900, title: "Old", release_date: "1999-01-01", vote_average: 8 }]);
    const result = await refreshRecommendations();
    expect(result).toMatchObject({ ok: true, value: { newReleases: { ok: false } } });
    expect(JSON.stringify(result)).toContain("TMDB has no new releases like your recent likes right now");
  });
});
