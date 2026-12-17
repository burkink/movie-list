// The public Watched list: keyset pagination over the Owner's watched films, with sort and
// filters (spec §5). Takes the database as an argument so tests can run it against PGlite.
import { and, count, eq, sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { films, userFilms } from "@/db/schema";
import { DEFAULT_QUERY, type WatchedFilters, type WatchedQuery, type WatchedSort } from "@/lib/watched-params";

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

export type WatchedFacets = { decades: number[]; genres: string[] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

// ---- Sort keys ------------------------------------------------------------------------------

type KeyType = "date" | "timestamptz" | "int" | "text";

/** One column of a sort order. Every key sorts nulls last. */
type SortKey = { expr: SQL; dir: "asc" | "desc"; type: KeyType; nullable: boolean };

const lowerTitle = sql`lower(${films.title})`;

const SORT_KEYS: Record<WatchedSort, SortKey[]> = {
  // Watch date newest first, undated films last, then creation time (legacy order), then id.
  recent: [
    { expr: sql`${userFilms.watchedOn}`, dir: "desc", type: "date", nullable: true },
    { expr: sql`${userFilms.createdAt}`, dir: "desc", type: "timestamptz", nullable: false },
    { expr: sql`${userFilms.tmdbId}`, dir: "desc", type: "int", nullable: false },
  ],
  // Release year newest first, films without a year last, then title A–Z.
  year: [
    { expr: sql`${films.year}`, dir: "desc", type: "int", nullable: true },
    { expr: lowerTitle, dir: "asc", type: "text", nullable: false },
    { expr: sql`${films.tmdbId}`, dir: "asc", type: "int", nullable: false },
  ],
  title: [
    { expr: lowerTitle, dir: "asc", type: "text", nullable: false },
    { expr: sql`${films.tmdbId}`, dir: "asc", type: "int", nullable: false },
  ],
};

const VALID: Record<KeyType, (v: string) => boolean> = {
  date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v),
  // Postgres's text form, e.g. "2020-01-01 00:05:00.123456+00".
  timestamptz: (v) => /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?([+-]\d{2}(:\d{2})?|Z)$/.test(v),
  int: (v) => /^-?\d{1,10}$/.test(v),
  text: (v) => v.length <= 500,
};

/** Position after the last row of a page: the sort it belongs to and that row's key values. */
type Cursor = { s: WatchedSort; k: (string | null)[] };

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

/** Decode a cursor for this sort. A malformed cursor, or one from another sort, gives null. */
export function decodeCursor(value: string | null | undefined, sort: WatchedSort): Cursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    const keys = SORT_KEYS[sort];
    if (parsed?.s !== sort || !Array.isArray(parsed.k) || parsed.k.length !== keys.length) return null;
    const ok = keys.every((key, i) => {
      const v = parsed.k[i];
      return v === null ? key.nullable : typeof v === "string" && VALID[key.type](v);
    });
    return ok ? { s: sort, k: parsed.k } : null;
  } catch {
    return null;
  }
}

function typed(value: string, type: KeyType): SQL {
  return sql`${value}::${sql.raw(type)}`;
}

/** Rows strictly after the cursor in the sort order (lexicographic, nulls last). */
function after(keys: SortKey[], values: (string | null)[]): SQL | undefined {
  const branches: SQL[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const v = values[i];
    if (v === null) continue; // nothing sorts after null on this key: nulls are last
    const beyond = key.dir === "desc" ? sql`${key.expr} < ${typed(v, key.type)}` : sql`${key.expr} > ${typed(v, key.type)}`;
    const strictly = key.nullable ? sql`(${beyond} or ${key.expr} is null)` : beyond;
    const equalBefore = keys
      .slice(0, i)
      .map((k, j) => (values[j] === null ? sql`${k.expr} is null` : sql`${k.expr} = ${typed(values[j]!, k.type)}`));
    branches.push(and(...equalBefore, strictly)!);
  }
  return branches.length ? sql`(${sql.join(branches, sql` or `)})` : sql`false`;
}

// ---- Filters --------------------------------------------------------------------------------

function where(ownerId: string, filters: WatchedFilters): SQL {
  return and(
    eq(userFilms.userId, ownerId),
    eq(userFilms.status, "watched"),
    filters.liked ? eq(userFilms.liked, true) : undefined,
    filters.decade !== null ? sql`${films.year} between ${filters.decade} and ${filters.decade + 9}` : undefined,
    filters.genre ? sql`${filters.genre} = any(${films.genres})` : undefined,
  )!;
}

// ---- Queries --------------------------------------------------------------------------------

export async function fetchWatchedPage(
  database: AnyPgDatabase,
  ownerId: string,
  query: WatchedQuery = DEFAULT_QUERY,
  cursorValue?: string | null,
  limit = WATCHED_PAGE_SIZE,
): Promise<WatchedPage> {
  const keys = SORT_KEYS[query.sort];
  const cursor = decodeCursor(cursorValue, query.sort);
  const rows = await database
    .select({
      tmdbId: films.tmdbId,
      title: films.title,
      year: films.year,
      posterPath: films.posterPath,
      liked: userFilms.liked,
      // Key values as text, so the cursor round-trips them exactly (microsecond timestamps).
      keys: sql<(string | null)[]>`array[${sql.join(
        keys.map((k) => sql`${k.expr}::text`),
        sql`, `,
      )}]`,
    })
    .from(userFilms)
    .innerJoin(films, eq(films.tmdbId, userFilms.tmdbId))
    .where(and(where(ownerId, query), cursor ? after(keys, cursor.k) : undefined))
    .orderBy(...keys.map((k) => sql`${k.expr} ${sql.raw(k.dir)} nulls last`))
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
    nextCursor: rows.length > limit && last ? encodeCursor({ s: query.sort, k: last.keys }) : null,
  };
}

export async function countWatched(
  database: AnyPgDatabase,
  ownerId: string,
  filters: WatchedFilters = DEFAULT_QUERY,
): Promise<number> {
  const [row] = await database
    .select({ n: count() })
    .from(userFilms)
    .innerJoin(films, eq(films.tmdbId, userFilms.tmdbId))
    .where(where(ownerId, filters));
  return row?.n ?? 0;
}

/** The decades and genres present among the Owner's Watched films, for the filter chips. */
export async function fetchWatchedFacets(database: AnyPgDatabase, ownerId: string): Promise<WatchedFacets> {
  const base = where(ownerId, DEFAULT_QUERY);
  const [decadeRows, genreRows] = await Promise.all([
    database
      .selectDistinct({ decade: sql<number>`(${films.year} / 10) * 10` })
      .from(userFilms)
      .innerJoin(films, eq(films.tmdbId, userFilms.tmdbId))
      .where(and(base, sql`${films.year} is not null`)),
    database
      .selectDistinct({ genre: sql<string>`unnest(${films.genres})` })
      .from(userFilms)
      .innerJoin(films, eq(films.tmdbId, userFilms.tmdbId))
      .where(base),
  ]);
  return {
    decades: decadeRows.map((r) => Number(r.decade)).sort((a, b) => a - b),
    genres: genreRows.map((r) => r.genre).sort((a, b) => a.localeCompare(b)),
  };
}
