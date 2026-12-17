// One Film's details for /film/[tmdbId] (spec §5). Takes the database as an argument so tests
// can run it against PGlite. The comment has its own query, for the Owner only.
import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { films, userFilms } from "@/db/schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

/** What anyone may see of a Film. Never the comment, and never Watchlist status. */
export type FilmDetails = {
  tmdbId: number;
  title: string;
  originalTitle: string | null;
  year: number | null;
  overview: string | null;
  posterPath: string | null;
  trailerKey: string | null;
  genres: string[];
  directors: string[];
  topCast: string[];
  runtime: number | null;
  voteAverage: number | null;
  /** Present only when the Owner has watched the Film. */
  watched: { liked: boolean; watchedOn: string | null } | null;
};

/** Parse a URL segment into a TMDB id, or null if it can't be one. */
export function parseTmdbId(value: string): number | null {
  return /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;
}

export async function fetchFilm(database: AnyPgDatabase, ownerId: string, tmdbId: number): Promise<FilmDetails | null> {
  const [row] = await database
    .select({
      tmdbId: films.tmdbId,
      title: films.title,
      originalTitle: films.originalTitle,
      year: films.year,
      overview: films.overview,
      posterPath: films.posterPath,
      trailerKey: films.trailerKey,
      genres: films.genres,
      directors: films.directors,
      topCast: films.topCast,
      runtime: films.runtime,
      voteAverage: films.voteAverage,
      status: userFilms.status,
      liked: userFilms.liked,
      watchedOn: userFilms.watchedOn,
    })
    .from(films)
    .leftJoin(userFilms, and(eq(userFilms.tmdbId, films.tmdbId), eq(userFilms.userId, ownerId)))
    .where(eq(films.tmdbId, tmdbId))
    .limit(1);
  if (!row) return null;

  const { status, liked, watchedOn, ...film } = row;
  return {
    ...film,
    originalTitle: film.originalTitle && film.originalTitle !== film.title ? film.originalTitle : null,
    watched: status === "watched" ? { liked: liked === true, watchedOn } : null,
  };
}

/** The Owner's comment on a Watched film. Call only after checking the Owner's session. */
export async function fetchOwnerComment(database: AnyPgDatabase, ownerId: string, tmdbId: number): Promise<string | null> {
  const [row] = await database
    .select({ comment: userFilms.comment })
    .from(userFilms)
    .where(and(eq(userFilms.userId, ownerId), eq(userFilms.tmdbId, tmdbId), eq(userFilms.status, "watched")))
    .limit(1);
  return row?.comment ?? null;
}
