import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";

import { fetchFilm, fetchOwnerComment, parseTmdbId } from "./film-query";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const OWNER = "74071301";

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await pg.exec(`
    insert into films (tmdb_id, title, original_title, year, overview, poster_path, trailer_key, genres, directors, top_cast, runtime, vote_average)
    values
      (1, 'The Intouchables', 'Intouchables', 2011, 'A true story.', '/p1.jpg', 'abc', '{Drama,Comedy}', '{Olivier Nakache}', '{François Cluzet,Omar Sy}', 113, 8.3),
      (2, 'Heat', 'Heat', 1995, null, null, null, '{}', '{}', '{}', null, null),
      (3, 'Saved for later', null, 2024, null, null, null, '{}', '{}', '{}', null, null),
      (4, 'Recommended only', null, 2025, null, null, null, '{}', '{}', '{}', null, null);
  `);
  await pg.query(
    `insert into user_films (user_id, tmdb_id, status, liked, watched_on, comment) values
      ($1, 1, 'watched', true, '2026-10-19', 'Loved it'),
      ($1, 2, 'watched', null, null, null),
      ($1, 3, 'watchlist', null, null, 'private watchlist note'),
      ('someone-else', 4, 'watched', true, '2026-01-01', 'their note')`,
    [OWNER],
  );
});

afterAll(async () => {
  await pg.close();
});

describe("fetchFilm", () => {
  it("returns public details and the watched verdict, never the comment", async () => {
    const film = await fetchFilm(db, OWNER, 1);
    expect(film).toMatchObject({
      tmdbId: 1,
      title: "The Intouchables",
      originalTitle: "Intouchables",
      year: 2011,
      trailerKey: "abc",
      genres: ["Drama", "Comedy"],
      topCast: ["François Cluzet", "Omar Sy"],
      runtime: 113,
      watched: { liked: true, watchedOn: "2026-10-19" },
    });
    expect(JSON.stringify(film)).not.toContain("Loved it");
    expect(film && "comment" in film).toBe(false);
  });

  it("hides an original title equal to the title, and treats a missing verdict as not liked", async () => {
    expect(await fetchFilm(db, OWNER, 2)).toMatchObject({ originalTitle: null, watched: { liked: false, watchedOn: null } });
  });

  it("shows a Watchlist film or another user's film without any watched data", async () => {
    const saved = await fetchFilm(db, OWNER, 3);
    expect(saved?.watched).toBeNull();
    expect(JSON.stringify(saved)).not.toContain("watchlist");
    expect((await fetchFilm(db, OWNER, 4))?.watched).toBeNull();
  });

  it("returns null for an unknown film", async () => {
    expect(await fetchFilm(db, OWNER, 999)).toBeNull();
  });
});

describe("fetchOwnerComment", () => {
  it("returns the comment of a Watched film only", async () => {
    expect(await fetchOwnerComment(db, OWNER, 1)).toBe("Loved it");
    expect(await fetchOwnerComment(db, OWNER, 2)).toBeNull();
    expect(await fetchOwnerComment(db, OWNER, 3)).toBeNull();
    expect(await fetchOwnerComment(db, OWNER, 4)).toBeNull();
  });
});

describe("parseTmdbId", () => {
  it("accepts positive integers only", () => {
    expect(parseTmdbId("77338")).toBe(77338);
    for (const bad of ["0", "-1", "01", "1.5", "abc", "1e5", "1234567890", ""]) expect(parseTmdbId(bad)).toBeNull();
  });
});
