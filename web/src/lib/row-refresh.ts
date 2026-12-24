// Shared by the two recommendation rows' Refresh (spec §8). No server-only imports, so tests run
// against PGlite and the browser code can use the types.
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { filmsNeedingDetails, type RecRow } from "@/lib/recs-mutations";
import type { FilmRow } from "@/lib/tmdb-map";
import { upsertFilm } from "@/lib/watched-mutations";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

/** The rows a Refresh can update, as they appear in `/api/refresh/[row]`. */
export type RowName = "for-you" | "new-releases";

/** A row's Refresh result. On failure, `reason` completes "Couldn't refresh For you: …". */
export type RowOutcome = { ok: true; row: RecRow } | { ok: false; reason: string };

/** A TMDB film as a `films` row, or null when TMDB doesn't have it (any more). */
export type FetchFilm = (tmdbId: number) => Promise<FilmRow | null>;

/** A reason the row can't be refreshed that the Owner should read as it is. */
export class RefreshError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RefreshError";
  }
}

/** TMDB allows about 40 requests a second; both rows together stay well under it. */
export const TMDB_CONCURRENCY = 6;

/** Run `fn` over `items`, at most `limit` at a time, and settle every call. */
export async function settleAll<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: "fulfilled", value: await fn(items[i]) };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Store TMDB details for the picked Films that have none or old ones, so every card opens a
 * complete film page. Returns the Films whose details were fetched, and the picks that can be
 * shown: all but those TMDB has deleted, which have no title or page. Throws if TMDB fails.
 */
export async function storeDetails<T extends { tmdbId: number }>(
  database: AnyPgDatabase,
  picked: readonly T[],
  fetchFilm: FetchFilm,
): Promise<{ shown: T[]; fetched: number[] }> {
  const needed = await filmsNeedingDetails(
    database,
    picked.map((p) => p.tmdbId),
  );
  const answers = await settleAll(needed, TMDB_CONCURRENCY, fetchFilm);
  const gone = new Set<number>();
  for (const [i, answer] of answers.entries()) {
    if (answer.status === "rejected") throw answer.reason;
    if (answer.value) await upsertFilm(database, answer.value);
    else gone.add(needed[i]);
  }
  return { shown: picked.filter((p) => !gone.has(p.tmdbId)), fetched: needed.filter((id) => !gone.has(id)) };
}
