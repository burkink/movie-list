// Database writes for the Owner's Watched films (ticket 08) and Watchlist (ticket 09). Takes the database as an argument so
// tests run against PGlite; the server actions in app/actions/watched.ts call these after
// requireOwner().
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { dismissals, films, userFilms } from "@/db/schema";
import type { FilmRow } from "@/lib/tmdb-map";
import type { WatchedInput } from "@/lib/watched-input";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export type FilmStatus = { status: "watched" | "watchlist"; liked: boolean | null };

/** What the edit form needs, including the Owner's private comment. */
export type WatchedEntry = WatchedInput & {
  tmdbId: number;
  title: string;
  year: number | null;
  posterPath: string | null;
};

/** A saved Film, as the Watchlist section shows it. */
export type WatchlistCard = { tmdbId: number; title: string; year: number | null; posterPath: string | null };

/** Insert a Film or refresh its TMDB details. */
export async function upsertFilm(database: AnyPgDatabase, row: FilmRow): Promise<void> {
  try {
    await database.insert(films).values(row).onConflictDoUpdate({ target: films.tmdbId, set: row });
  } catch (error) {
    // imdb_id is unique, and TMDB occasionally gives two films the same one: keep this film without it.
    if (row.imdbId && /imdb_id/.test(String((error as { cause?: unknown }).cause ?? error))) {
      await upsertFilm(database, { ...row, imdbId: null });
      return;
    }
    throw error;
  }
}

/**
 * Mark a Film watched. A Watchlist entry flips to watched in place (spec §6.1); a Film that is
 * already watched is left alone and reported as "exists", so there is never a duplicate.
 */
export async function addWatched(
  database: AnyPgDatabase,
  ownerId: string,
  tmdbId: number,
  input: WatchedInput,
): Promise<"added" | "exists"> {
  const values = { liked: input.liked, watchedOn: input.watchedOn, comment: input.comment };
  const rows = await database
    .insert(userFilms)
    .values({ userId: ownerId, tmdbId, status: "watched", ...values })
    .onConflictDoUpdate({
      target: [userFilms.userId, userFilms.tmdbId],
      set: { status: "watched", ...values, createdAt: sql`now()`, updatedAt: sql`now()` },
      setWhere: sql`${userFilms.status} = 'watchlist'`,
    })
    .returning({ tmdbId: userFilms.tmdbId });
  if (rows.length !== 1) return "exists";
  // A Watched film needs no Dismissal: drop any, so the Dismissed list holds no Watched films.
  await database.delete(dismissals).where(and(eq(dismissals.userId, ownerId), eq(dismissals.tmdbId, tmdbId)));
  return "added";
}

/** Change the verdict, date and comment of a Watched film. False if it isn't watched. */
export async function updateWatched(
  database: AnyPgDatabase,
  ownerId: string,
  tmdbId: number,
  input: WatchedInput,
): Promise<boolean> {
  const rows = await database
    .update(userFilms)
    .set({ liked: input.liked, watchedOn: input.watchedOn, comment: input.comment, updatedAt: sql`now()` })
    .where(and(eq(userFilms.userId, ownerId), eq(userFilms.tmdbId, tmdbId), eq(userFilms.status, "watched")))
    .returning({ tmdbId: userFilms.tmdbId });
  return rows.length === 1;
}

/** Delete a Watched film (the Film's TMDB details stay). False if it wasn't watched. */
export async function removeWatched(database: AnyPgDatabase, ownerId: string, tmdbId: number): Promise<boolean> {
  const rows = await database
    .delete(userFilms)
    .where(and(eq(userFilms.userId, ownerId), eq(userFilms.tmdbId, tmdbId), eq(userFilms.status, "watched")))
    .returning({ tmdbId: userFilms.tmdbId });
  return rows.length === 1;
}

export async function fetchWatchedEntry(
  database: AnyPgDatabase,
  ownerId: string,
  tmdbId: number,
): Promise<WatchedEntry | null> {
  const [row] = await database
    .select({
      tmdbId: films.tmdbId,
      title: films.title,
      year: films.year,
      posterPath: films.posterPath,
      liked: userFilms.liked,
      watchedOn: userFilms.watchedOn,
      comment: userFilms.comment,
    })
    .from(userFilms)
    .innerJoin(films, eq(films.tmdbId, userFilms.tmdbId))
    .where(and(eq(userFilms.userId, ownerId), eq(userFilms.tmdbId, tmdbId), eq(userFilms.status, "watched")))
    .limit(1);
  return row ? { ...row, liked: row.liked ?? false, comment: row.comment || null } : null;
}

/** The Owner's status for each of these Films, for the search palette's badges. */
export async function fetchStatuses(
  database: AnyPgDatabase,
  ownerId: string,
  tmdbIds: number[],
): Promise<Map<number, FilmStatus>> {
  if (tmdbIds.length === 0) return new Map();
  const rows = await database
    .select({ tmdbId: userFilms.tmdbId, status: userFilms.status, liked: userFilms.liked })
    .from(userFilms)
    .where(and(eq(userFilms.userId, ownerId), inArray(userFilms.tmdbId, tmdbIds)));
  return new Map(rows.map((r) => [r.tmdbId, { status: r.status, liked: r.liked }]));
}

/**
 * Save a Film to the Watchlist. A Film that is already watched is refused ("watched") and one
 * already saved is left alone, so a Watched film never goes back to the Watchlist. Saving a
 * dismissed Film ends its Dismissal in the same statement: one state wins (ticket 12).
 */
export async function saveToWatchlist(
  database: AnyPgDatabase,
  ownerId: string,
  tmdbId: number,
): Promise<"saved" | "already-saved" | "watched"> {
  const result = await database.execute(sql`
    with undismiss as (
      delete from ${dismissals}
      where user_id = ${ownerId} and tmdb_id = ${tmdbId}
        and not exists (select 1 from ${userFilms} where user_id = ${ownerId} and tmdb_id = ${tmdbId})
    )
    insert into ${userFilms} (user_id, tmdb_id, status)
    values (${ownerId}, ${tmdbId}, 'watchlist')
    on conflict (user_id, tmdb_id) do nothing
    returning tmdb_id`);
  if ((result as unknown as { rows: unknown[] }).rows.length === 1) return "saved";
  const status = (await fetchStatuses(database, ownerId, [tmdbId])).get(tmdbId);
  return status?.status === "watched" ? "watched" : "already-saved";
}

/** Take a Film off the Watchlist. False if it wasn't on it (a Watched film is never touched). */
export async function removeFromWatchlist(database: AnyPgDatabase, ownerId: string, tmdbId: number): Promise<boolean> {
  const rows = await database
    .delete(userFilms)
    .where(and(eq(userFilms.userId, ownerId), eq(userFilms.tmdbId, tmdbId), eq(userFilms.status, "watchlist")))
    .returning({ tmdbId: userFilms.tmdbId });
  return rows.length === 1;
}

/** The Owner's Watchlist, most recently saved first. */
export async function fetchWatchlist(database: AnyPgDatabase, ownerId: string): Promise<WatchlistCard[]> {
  return database
    .select({ tmdbId: films.tmdbId, title: films.title, year: films.year, posterPath: films.posterPath })
    .from(userFilms)
    .innerJoin(films, eq(films.tmdbId, userFilms.tmdbId))
    .where(and(eq(userFilms.userId, ownerId), eq(userFilms.status, "watchlist")))
    .orderBy(desc(userFilms.createdAt), films.title);
}
