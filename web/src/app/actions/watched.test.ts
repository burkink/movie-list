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
const fetchFilmRow = vi.fn();
const searchMovies = vi.fn();

class NotOwnerError extends Error {
  constructor() {
    super("Only the Owner can do this.");
  }
}

vi.mock("next/cache", () => ({ updateTag }));
vi.mock("@/db", () => ({ db: () => testDb }));
vi.mock("@/lib/require-owner", () => ({ requireOwner, NotOwnerError }));
vi.mock("@/lib/tmdb", () => ({ fetchFilmRow, searchMovies, TmdbError: class TmdbError extends Error {} }));

const actions = await import("./watched");

const details = (id: number, title: string) =>
  filmRow({ id, title, release_date: "2025-06-27", genres: [{ name: "Drama" }] }, new Date());
const entry = { liked: true, watchedOn: "2026-12-17", comment: "Loved it" };

async function count(sql: string, params: unknown[] = []) {
  const { rows } = await pg.query<{ n: number }>(sql, params);
  return Number(rows[0].n);
}

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "./drizzle" });
});

afterAll(async () => {
  await pg.close();
});

beforeEach(() => {
  vi.stubEnv("OWNER_GITHUB_ID", OWNER);
  requireOwner.mockReset().mockResolvedValue({ user: { githubId: OWNER } });
  updateTag.mockReset();
  fetchFilmRow.mockReset().mockImplementation(async (id: number) => details(id, `Film ${id}`));
  searchMovies.mockReset();
});

describe("Owner only", () => {
  it("refuses every action for a Visitor before touching TMDB or the database", async () => {
    requireOwner.mockRejectedValue(new NotOwnerError());
    const refused = { ok: false, error: "Only the Owner can do this." };

    expect(await actions.searchFilms("sorry baby")).toEqual(refused);
    expect(await actions.addWatchedFilm(10, entry)).toEqual(refused);
    expect(await actions.getWatchedEntry(10)).toEqual(refused);
    expect(await actions.updateWatchedFilm(10, entry)).toEqual(refused);
    expect(await actions.removeWatchedFilm(10)).toEqual(refused);

    expect(searchMovies).not.toHaveBeenCalled();
    expect(fetchFilmRow).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
    expect(await count("select count(*) n from user_films")).toBe(0);
  });
});

describe("addWatchedFilm", () => {
  it("upserts the TMDB details, creates the Watched film and updates the caches", async () => {
    expect(await actions.addWatchedFilm(10, entry)).toEqual({ ok: true, value: "added" });
    expect(fetchFilmRow).toHaveBeenCalledWith(10);
    expect(await count("select count(*) n from films where tmdb_id = 10 and genres = '{Drama}'")).toBe(1);
    expect(await count("select count(*) n from user_films where tmdb_id = 10 and status = 'watched' and liked")).toBe(1);
    expect(updateTag.mock.calls.flat()).toEqual(["watched", "stats", "film-10"]);
  });

  it("never creates a duplicate: a second add reports 'exists' and changes nothing", async () => {
    updateTag.mockReset();
    expect(await actions.addWatchedFilm(10, { liked: false, watchedOn: null, comment: null })).toEqual({
      ok: true,
      value: "exists",
    });
    expect(fetchFilmRow).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
    expect(await count("select count(*) n from user_films where tmdb_id = 10 and liked")).toBe(1);
  });

  it("refreshes stale details of a known Film when it is added", async () => {
    await pg.query("insert into films (tmdb_id, title) values (11, 'Old title')");
    await actions.addWatchedFilm(11, entry);
    expect(await count("select count(*) n from films where tmdb_id = 11 and title = 'Film 11'")).toBe(1);
  });

  it("rejects bad input without calling TMDB", async () => {
    expect(await actions.addWatchedFilm(-1, entry)).toMatchObject({ ok: false });
    expect(await actions.addWatchedFilm(12, { liked: "yes" })).toMatchObject({ ok: false });
    expect(await actions.addWatchedFilm(12, { liked: true, watchedOn: "2999-01-01" })).toMatchObject({ ok: false });
    expect(fetchFilmRow).not.toHaveBeenCalled();
  });
});

describe("edit, remove and search", () => {
  it("reads and edits the entry, including the comment", async () => {
    expect(await actions.getWatchedEntry(10)).toMatchObject({ ok: true, value: { comment: "Loved it", liked: true } });
    const edited = await actions.updateWatchedFilm(10, { liked: false, watchedOn: "2026-12-01", comment: "" });
    expect(edited).toMatchObject({ ok: true, value: { liked: false, watchedOn: "2026-12-01", comment: null } });
    expect(updateTag).toHaveBeenCalledWith("film-10");
  });

  it("removes a Watched film, and reports one that is already gone", async () => {
    expect(await actions.removeWatchedFilm(11)).toEqual({ ok: true, value: null });
    expect(await actions.removeWatchedFilm(11)).toMatchObject({ ok: false });
    expect(await count("select count(*) n from user_films where tmdb_id = 11")).toBe(0);
  });

  it("marks search hits the Owner has already watched", async () => {
    searchMovies.mockResolvedValue([
      { tmdbId: 10, title: "Film 10", year: 2025, posterPath: null },
      { tmdbId: 99, title: "New", year: 2024, posterPath: null },
    ]);
    const result = await actions.searchFilms("  film  ");
    expect(searchMovies).toHaveBeenCalledWith("film");
    expect(result).toEqual({
      ok: true,
      value: [
        { tmdbId: 10, title: "Film 10", year: 2025, posterPath: null, status: { status: "watched", liked: false } },
        { tmdbId: 99, title: "New", year: 2024, posterPath: null, status: null },
      ],
    });
    expect(await actions.searchFilms("   ")).toEqual({ ok: true, value: [] });
  });
});
