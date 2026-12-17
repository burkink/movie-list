// The public Watched list: keyset pagination over the Owner's watched films.
// Takes the database as an argument so tests can run it against PGlite.
import { and, desc, eq, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { films, userFilms } from "@/db/schema";

export const WATCHED_PAGE_SIZE = 48;

/** What a Visitor may see of a Watched film. Never the comment. */
export type WatchedCard = {
  tmdbId: number;
  title: string;
  year: number | null;
  posterPath: string | null;
  liked: boolean;
};

export type WatchedPage = { items: WatchedCard[]; nextCursor: string | null };

/** Position after the last row of a page: watch date, creation time (exact, as text), TMDB id. */
type Cursor = { w: string | null; c: string; t: number };

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeCursor(value: string | null | undefined): Cursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    const validDate = parsed.w === null || (typeof parsed.w === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.w));
    if (validDate && typeof parsed.c === "string" && !Number.isNaN(Date.parse(parsed.c)) && Number.isInteger(parsed.t)) {
      return { w: parsed.w, c: parsed.c, t: parsed.t };
    }
  } catch {
    // fall through: an invalid cursor starts from the top
  }
  return null;
}

// Order: watch date newest first with undated films last, then creation time, then TMDB id.
const createdAtText = sql<string>`${userFilms.createdAt}::text`;

function after(cursor: Cursor): SQL | undefined {
  const createdAt = sql`${cursor.c}::timestamptz`;
  const sameDate = or(
    lt(userFilms.createdAt, createdAt),
    and(eq(userFilms.createdAt, createdAt), lt(userFilms.tmdbId, cursor.t)),
  );
  if (cursor.w === null) return and(isNull(userFilms.watchedOn), sameDate);
  return or(
    lt(userFilms.watchedOn, cursor.w),
    and(eq(userFilms.watchedOn, cursor.w), sameDate),
    isNull(userFilms.watchedOn),
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export async function fetchWatchedPage(
  database: AnyPgDatabase,
  ownerId: string,
  cursorValue?: string | null,
  limit = WATCHED_PAGE_SIZE,
): Promise<WatchedPage> {
  const cursor = decodeCursor(cursorValue);
  const rows = await database
    .select({
      tmdbId: films.tmdbId,
      title: films.title,
      year: films.year,
      posterPath: films.posterPath,
      liked: userFilms.liked,
      watchedOn: userFilms.watchedOn,
      createdAt: createdAtText,
    })
    .from(userFilms)
    .innerJoin(films, eq(films.tmdbId, userFilms.tmdbId))
    .where(and(eq(userFilms.userId, ownerId), eq(userFilms.status, "watched"), cursor ? after(cursor) : undefined))
    .orderBy(sql`${userFilms.watchedOn} desc nulls last`, desc(userFilms.createdAt), desc(userFilms.tmdbId))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map((r) => ({
      tmdbId: r.tmdbId,
      title: r.title,
      year: r.year,
      posterPath: r.posterPath,
      liked: r.liked === true,
    })),
    nextCursor: rows.length > limit && last ? encodeCursor({ w: last.watchedOn, c: last.createdAt, t: last.tmdbId }) : null,
  };
}
