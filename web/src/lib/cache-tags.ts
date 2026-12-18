// Cache tags shared by the cached readers and the Owner's server actions. No server-only imports,
// so actions and tests can use them freely.

/** Every Watched list, count and facet; mutations of Watched films must update it. */
export const WATCHED_TAG = "watched";

/** 03 Stats (spec §8); updated together with WATCHED_TAG. */
export const STATS_TAG = "stats";

/** The recommendation rows in 01 Recommendations; a Refresh updates it. */
export const RECS_TAG = "recs";

/** One Film's page and modal. */
export function filmTag(tmdbId: number): string {
  return `film-${tmdbId}`;
}
