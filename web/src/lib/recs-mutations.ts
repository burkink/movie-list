// Database reads and writes for the recommendation rows (tickets 11 and 15). Takes the database as an
// argument so tests run against PGlite.
import { and, desc, eq, inArray, not, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { dismissals, films, recBatches, recItems, userFilms } from "@/db/schema";
import { isStale } from "@/lib/film-freshness";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export type RecSource = "als" | "tmdb_new";

/** Batches kept per source; older ones are pruned by each Refresh (spec §6.1). */
export const KEEP_BATCHES = 20;

/** A Film in a recommendation row: public columns only. */
export type RecCard = { tmdbId: number; title: string; year: number | null; posterPath: string | null };

/** The row as everyone sees it: the latest Batch, best first. */
export type RecRow = { createdAt: string; items: RecCard[] };

export type RecItemInput = { tmdbId: number; score: number };

/** The most recent Liked Watched films: newest watch date first, undated ones last. */
export async function fetchSeeds(database: AnyPgDatabase, ownerId: string, limit: number): Promise<number[]> {
  const rows = await database
    .select({ tmdbId: userFilms.tmdbId })
    .from(userFilms)
    .where(and(eq(userFilms.userId, ownerId), eq(userFilms.status, "watched"), eq(userFilms.liked, true)))
    .orderBy(sql`${userFilms.watchedOn} desc nulls last`, desc(userFilms.createdAt), userFilms.tmdbId)
    .limit(limit);
  return rows.map((r) => r.tmdbId);
}

/**
 * Every Watched film the For-you row can learn from: its IMDb ID and whether the Owner Liked it. An
 * unset verdict counts as not Liked. Films without a usable IMDb ID can't be matched to MovieLens.
 */
export async function fetchWatchedVerdicts(
  database: AnyPgDatabase,
  ownerId: string,
): Promise<{ imdbId: string; liked: boolean }[]> {
  const rows = await database
    .select({ imdbId: films.imdbId, liked: userFilms.liked })
    .from(userFilms)
    .innerJoin(films, eq(films.tmdbId, userFilms.tmdbId))
    .where(and(eq(userFilms.userId, ownerId), eq(userFilms.status, "watched"), sql`${films.imdbId} ~ '^tt[0-9]{1,10}$'`))
    .orderBy(films.imdbId);
  return rows.map((r) => ({ imdbId: r.imdbId!, liked: r.liked === true }));
}

/**
 * What a row must leave out: every Watched film, the Watchlist, active Snoozes and Not interested
 * (`excluded`), and, kept apart because New releases may still fall back on them, the Films in the
 * last `recentBatches` Batches of this source (`recentlyShown`).
 */
export async function fetchExclusions(
  database: AnyPgDatabase,
  ownerId: string,
  source: RecSource,
  recentBatches: number,
): Promise<{ excluded: Set<number>; recentlyShown: Set<number> }> {
  const [owned, dismissed, recent] = await Promise.all([
    database.select({ tmdbId: userFilms.tmdbId }).from(userFilms).where(eq(userFilms.userId, ownerId)),
    database
      .select({ tmdbId: dismissals.tmdbId })
      .from(dismissals)
      .where(
        and(
          eq(dismissals.userId, ownerId),
          sql`(${dismissals.kind} = 'never' or ${dismissals.until} > now())`,
        ),
      ),
    database
      .select({ tmdbId: recItems.tmdbId })
      .from(recItems)
      .where(
        inArray(
          recItems.batchId,
          database
            .select({ id: recBatches.id })
            .from(recBatches)
            .where(and(eq(recBatches.userId, ownerId), eq(recBatches.source, source)))
            .orderBy(desc(recBatches.createdAt), desc(recBatches.id))
            .limit(recentBatches),
        ),
      ),
  ]);
  return {
    excluded: new Set([...owned, ...dismissed].map((r) => r.tmdbId)),
    recentlyShown: new Set(recent.map((r) => r.tmdbId)),
  };
}

/** Of these Films, the ones with no stored details or details fetched more than 5 months ago (spec §15). */
export async function filmsNeedingDetails(database: AnyPgDatabase, tmdbIds: number[]): Promise<number[]> {
  if (tmdbIds.length === 0) return [];
  const fresh = await database
    .select({ tmdbId: films.tmdbId })
    .from(films)
    .where(and(inArray(films.tmdbId, tmdbIds), not(isStale)));
  const have = new Set(fresh.map((r) => r.tmdbId));
  return tmdbIds.filter((id) => !have.has(id));
}

/**
 * Store a Batch and its items in one statement, so a failure can't leave an empty Batch behind
 * (the Neon HTTP driver has no transactions). Items are ranked in the order given.
 */
export async function storeBatch(
  database: AnyPgDatabase,
  ownerId: string,
  source: RecSource,
  items: RecItemInput[],
  modelVersion: string | null = null,
): Promise<number> {
  if (items.length === 0) throw new Error("A Batch needs at least one item.");
  const values = sql.join(
    items.map((item, i) => sql`(${item.tmdbId}::integer, ${i + 1}::smallint, ${item.score}::real)`),
    sql`, `,
  );
  const result = await database.execute<{ batch_id: number }>(sql`
    with batch as (
      insert into ${recBatches} (user_id, source, model_version)
      values (${ownerId}, ${source}, ${modelVersion})
      returning id
    )
    insert into ${recItems} (batch_id, tmdb_id, rank, score)
    select batch.id, item.tmdb_id, item.rank, item.score
    from batch, (values ${values}) as item (tmdb_id, rank, score)
    returning batch_id`);
  const rows = (result as unknown as { rows: { batch_id: number | string }[] }).rows;
  return Number(rows[0].batch_id);
}

/** Delete all but the newest `keep` Batches of a source; their items go with them. */
export async function pruneBatches(
  database: AnyPgDatabase,
  ownerId: string,
  source: RecSource,
  keep: number = KEEP_BATCHES,
): Promise<void> {
  const newest = database
    .select({ id: recBatches.id })
    .from(recBatches)
    .where(and(eq(recBatches.userId, ownerId), eq(recBatches.source, source)))
    .orderBy(desc(recBatches.createdAt), desc(recBatches.id))
    .limit(keep);
  await database
    .delete(recBatches)
    .where(
      and(eq(recBatches.userId, ownerId), eq(recBatches.source, source), sql`${recBatches.id} not in (${newest})`),
    );
}

/** The latest Batch of a source with its Films in rank order, or null before the first Refresh. */
export async function fetchLatestBatch(
  database: AnyPgDatabase,
  ownerId: string,
  source: RecSource,
): Promise<RecRow | null> {
  const [batch] = await database
    .select({ id: recBatches.id, createdAt: recBatches.createdAt })
    .from(recBatches)
    .where(and(eq(recBatches.userId, ownerId), eq(recBatches.source, source)))
    .orderBy(desc(recBatches.createdAt), desc(recBatches.id))
    .limit(1);
  if (!batch) return null;
  const items = await database
    .select({ tmdbId: films.tmdbId, title: films.title, year: films.year, posterPath: films.posterPath })
    .from(recItems)
    .innerJoin(films, eq(films.tmdbId, recItems.tmdbId))
    .where(eq(recItems.batchId, batch.id))
    .orderBy(recItems.rank);
  return { createdAt: batch.createdAt.toISOString(), items };
}
