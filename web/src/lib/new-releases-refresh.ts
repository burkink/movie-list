// One Refresh of the New-releases row (spec §5.2, §8). TMDB comes in as an argument, so tests run
// without the network; the route handler passes the real client.
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { NEW_RELEASES, pickNewReleases, rankCandidates, type TmdbRecommendation } from "@/lib/new-releases";
import { fetchExclusions, fetchSeeds, pruneBatches, storeBatch } from "@/lib/recs-mutations";
import { type FetchFilm, RefreshError, settleAll, storeDetails, TMDB_CONCURRENCY } from "@/lib/row-refresh";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export type NewReleasesTmdb = {
  recommendations: (tmdbId: number) => Promise<TmdbRecommendation[]>;
  film: FetchFilm;
};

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

  const { shown, fetched } = await storeDetails(database, picked, tmdb.film);
  if (shown.length === 0) throw new RefreshError("TMDB no longer has the films it recommended");

  await storeBatch(database, ownerId, "tmdb_new", shown);
  await pruneBatches(database, ownerId, "tmdb_new");
  return { tmdbIds: shown.map((c) => c.tmdbId), fetched };
}
