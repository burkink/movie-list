// One Refresh of the For-you row (spec §5.1, §8). The recommendations API and TMDB come in as
// arguments, so tests run without the network; the route handler passes the real clients.
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { fetchExclusions, fetchWatchedVerdicts, pruneBatches, storeBatch } from "@/lib/recs-mutations";
import { type FetchFilm, RefreshError, storeDetails } from "@/lib/row-refresh";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export const FOR_YOU = {
  /** Films in a row. */
  size: 12,
  /** The API samples from this many of the best-scoring Films. */
  pool: 100,
  /** Softmax temperature on normalised scores, as for the New-releases row. */
  temperature: 0.1,
  /** Films in this many recent For-you Batches are left out. */
  recentBatches: 3,
} as const;

/** The body of `POST /v1/recommendations` (spec §7). */
export type RecRequest = {
  watched: { imdb_id: string; liked: boolean }[];
  exclude_tmdb_ids: number[];
  n: number;
  pool_size: number;
  temperature: number;
};

export type RecResponse = { modelVersion: string; items: { tmdbId: number; score: number }[] };

/** Every Watched film with its verdict, and every Film the row must leave out. */
export async function buildRecRequest(database: AnyPgDatabase, ownerId: string): Promise<RecRequest> {
  const [watched, { excluded, recentlyShown }] = await Promise.all([
    fetchWatchedVerdicts(database, ownerId),
    fetchExclusions(database, ownerId, "als", FOR_YOU.recentBatches),
  ]);
  return {
    watched: watched.map((w) => ({ imdb_id: w.imdbId, liked: w.liked })),
    exclude_tmdb_ids: [...new Set([...excluded, ...recentlyShown])].sort((a, b) => a - b),
    n: FOR_YOU.size,
    pool_size: FOR_YOU.pool,
    temperature: FOR_YOU.temperature,
  };
}

/**
 * Build and store a new For-you Batch from the API's answer, in its order. Throws, leaving the
 * previous Batch in place, when there is nothing to send, the API or TMDB fails, or the API has no
 * Films left. Returns the Films whose details were fetched.
 */
export async function refreshForYou(
  database: AnyPgDatabase,
  ownerId: string,
  services: { recommend: (request: RecRequest) => Promise<RecResponse>; film: FetchFilm },
): Promise<{ fetched: number[] }> {
  const request = await buildRecRequest(database, ownerId);
  if (request.watched.length === 0) throw new RefreshError("no Watched films to learn from yet");

  const { modelVersion, items } = await services.recommend(request);
  const { shown, fetched } = await storeDetails(database, items, services.film);
  if (shown.length === 0) throw new RefreshError("there are no films left to recommend");

  await storeBatch(database, ownerId, "als", shown, modelVersion);
  await pruneBatches(database, ownerId, "als");
  return { fetched };
}
