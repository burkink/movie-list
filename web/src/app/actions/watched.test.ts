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
const findFilmRow = vi.fn();
const searchMovies = vi.fn();

class NotOwnerError extends Error {
  constructor() {
    super("Only the Owner can do this.");
  }
}

vi.mock("next/cache", () => ({ updateTag }));
vi.mock("@/db", () => ({ db: () => testDb }));
vi.mock("@/lib/require-owner", () => ({ requireOwner, NotOwnerError }));
vi.mock("@/lib/tmdb", () => ({ findFilmRow, searchMovies, TmdbError: class TmdbError extends Error {} }));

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
  findFilmRow.mockReset().mockImplementation(async (id: number) => details(id, `Film ${id}`));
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
    expect(await actions.getWatchlist()).toEqual(refused);
    expect(await actions.saveFilm(10)).toEqual(refused);
    expect(await actions.unsaveFilm(10)).toEqual(refused);
    expect(await actions.getOverdueFilms()).toEqual(refused);

    expect(searchMovies).not.toHaveBeenCalled();
    expect(findFilmRow).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
    expect(await count("select count(*) n from user_films")).toBe(0);
  });
});

describe("addWatchedFilm", () => {
  it("upserts the TMDB details, creates the Watched film and updates the caches", async () => {
    expect(await actions.addWatchedFilm(10, entry)).toEqual({ ok: true, value: "added" });
    expect(findFilmRow).toHaveBeenCalledWith(10);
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
    expect(findFilmRow).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
    expect(await count("select count(*) n from user_films where tmdb_id = 10 and liked")).toBe(1);
  });

  it("refreshes a known Film's details when they are over 5 months old", async () => {
    await pg.query("insert into films (tmdb_id, title, fetched_at) values (11, 'Old title', now() - interval '5 months 1 day')");
    await actions.addWatchedFilm(11, entry);
    expect(await count("select count(*) n from films where tmdb_id = 11 and title = 'Film 11'")).toBe(1);
  });

  it("adds a known Film with fresh details without calling TMDB", async () => {
    await pg.query("insert into films (tmdb_id, title, fetched_at) values (13, 'Fresh', now() - interval '4 months')");
    await pg.query("insert into films (tmdb_id, title, fetched_at) values (14, 'Fresh too', now() - interval '4 months')");
    expect(await actions.addWatchedFilm(13, entry)).toEqual({ ok: true, value: "added" });
    expect(await actions.saveFilm(14)).toEqual({ ok: true, value: "saved" });
    expect(findFilmRow).not.toHaveBeenCalled();
    expect(await count("select count(*) n from films where title in ('Fresh', 'Fresh too')")).toBe(2);
    await pg.query("delete from user_films where tmdb_id in (13, 14)");
  });

  it("says so when TMDB has deleted the film, and adds nothing", async () => {
    findFilmRow.mockResolvedValue(null);
    const gone = { ok: false, error: "TMDB doesn't have that film any more." };
    expect(await actions.addWatchedFilm(15, entry)).toEqual(gone);
    expect(await actions.saveFilm(15)).toEqual(gone);
    expect(await count("select count(*) n from user_films where tmdb_id = 15")).toBe(0);
  });

  it("rejects bad input without calling TMDB", async () => {
    expect(await actions.addWatchedFilm(-1, entry)).toMatchObject({ ok: false });
    expect(await actions.addWatchedFilm(12, { liked: "yes" })).toMatchObject({ ok: false });
    expect(await actions.addWatchedFilm(12, { liked: true, watchedOn: "2999-01-01" })).toMatchObject({ ok: false });
    expect(findFilmRow).not.toHaveBeenCalled();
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

describe("Watchlist", () => {
  it("saves a film with its TMDB details, once", async () => {
    expect(await actions.saveFilm(30)).toEqual({ ok: true, value: "saved" });
    expect(findFilmRow).toHaveBeenCalledWith(30);
    expect(updateTag.mock.calls.flat()).toEqual(["film-30"]);
    findFilmRow.mockClear();
    expect(await actions.saveFilm(30)).toEqual({ ok: true, value: "already-saved" });
    expect(findFilmRow).not.toHaveBeenCalled();
    expect(await count("select count(*) n from user_films where tmdb_id = 30 and status = 'watchlist'")).toBe(1);
    expect(await actions.getWatchlist()).toEqual({
      ok: true,
      value: [{ tmdbId: 30, title: "Film 30", year: 2025, posterPath: null }],
    });
  });

  it("refuses to save a film that is already watched, without calling TMDB", async () => {
    expect(await actions.saveFilm(10)).toEqual({ ok: false, error: "You've already watched this film." });
    expect(findFilmRow).not.toHaveBeenCalled();
    expect(await count("select count(*) n from user_films where tmdb_id = 10 and status = 'watched'")).toBe(1);
  });

  it("marks a saved film watched in place: one row, now watched, off the Watchlist", async () => {
    expect(await actions.addWatchedFilm(30, entry)).toEqual({ ok: true, value: "added" });
    expect(await count("select count(*) n from user_films where tmdb_id = 30")).toBe(1);
    expect(await count("select count(*) n from user_films where tmdb_id = 30 and status = 'watched' and liked")).toBe(1);
    expect(await actions.getWatchlist()).toEqual({ ok: true, value: [] });
    expect(updateTag.mock.calls.flat()).toEqual(expect.arrayContaining(["watched", "stats", "film-30"]));
  });

  it("removes a saved film, and never a Watched one", async () => {
    await actions.saveFilm(31);
    updateTag.mockReset();
    expect(await actions.unsaveFilm(31)).toEqual({ ok: true, value: null });
    expect(await actions.unsaveFilm(31)).toMatchObject({ ok: false });
    expect(await actions.unsaveFilm(30)).toMatchObject({ ok: false });
    expect(await count("select count(*) n from user_films where tmdb_id = 30")).toBe(1);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("marks saved films in search results", async () => {
    await actions.saveFilm(32);
    searchMovies.mockResolvedValue([{ tmdbId: 32, title: "Film 32", year: 2025, posterPath: null }]);
    expect(await actions.searchFilms("film 32")).toEqual({
      ok: true,
      value: [{ tmdbId: 32, title: "Film 32", year: 2025, posterPath: null, status: { status: "watchlist", liked: null } }],
    });
  });
});
