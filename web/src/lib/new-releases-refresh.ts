// One Refresh of the New-releases row (spec §5.2, §8). TMDB comes in as an argument, so tests run
// without the network; the server action passes the real client.
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { NEW_RELEASES, pickNewReleases, rankCandidates, type TmdbRecommendation } from "@/lib/new-releases";
import {
  fetchExclusions,
  fetchSeeds,
  filmsNeedingDetails,
  pruneBatches,
  storeBatch,
} from "@/lib/recs-mutations";
import type { FilmRow } from "@/lib/tmdb-map";
import { upsertFilm } from "@/lib/watched-mutations";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export type NewReleasesTmdb = {
  recommendations: (tmdbId: number) => Promise<TmdbRecommendation[]>;
  filmRow: (tmdbId: number) => Promise<FilmRow>;
};

/** A reason the row can't be refreshed that the Owner should read as it is. */
export class RefreshError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RefreshError";
  }
}

/** TMDB allows about 40 requests a second; stay well under it. */
const TMDB_CONCURRENCY = 6;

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
 * Build and store a new New-releases Batch. Throws, leaving the previous Batch in place, when
 * there are no seeds, TMDB fails, or no candidate is left. Returns the Films in the new Batch and
 * the ones whose details were fetched.
 */
export async function refreshNewReleases(
  database: AnyPgDatabase,
  ownerId: string,
  tmdb: NewReleasesTmdb,
  random: () => number,
): Promise<{ tmdbIds: number[]; fetched: number[] }> {
  const seeds = await fetchSeeds(database, ownerId, NEW_RELEASES.seeds);
  if (seeds.length === 0) throw new RefreshError("no Liked Watched films to pick from yet");

  const answers = await settleAll(seeds, TMDB_CONCURRENCY, tmdb.recommendations);
  const perSeed = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value] : []));
  if (perSeed.length === 0) throw (answers[0] as PromiseRejectedResult).reason;

  const { excluded, recentlyShown } = await fetchExclusions(database, ownerId, "tmdb_new", NEW_RELEASES.recentBatches);
  const picked = pickNewReleases(rankCandidates(perSeed, excluded), recentlyShown, random);
  if (picked.length === 0) throw new RefreshError("TMDB has no new releases like your recent likes right now");

  const ids = picked.map((c) => c.tmdbId);
  const fetched = await filmsNeedingDetails(database, ids);
  const rows = await settleAll(fetched, TMDB_CONCURRENCY, tmdb.filmRow);
  for (const row of rows) {
    if (row.status === "rejected") throw row.reason;
    await upsertFilm(database, row.value);
  }

  await storeBatch(database, ownerId, "tmdb_new", picked);
  await pruneBatches(database, ownerId, "tmdb_new");
  return { tmdbIds: ids, fetched };
}
