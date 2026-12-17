import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { db } from "@/db";
import { DEFAULT_QUERY, type WatchedFilters, type WatchedQuery } from "@/lib/watched-params";
import {
  countWatched,
  fetchWatchedFacets,
  fetchWatchedPage,
  type WatchedCard,
  type WatchedFacets,
  type WatchedPage,
} from "@/lib/watched-query";

/** Cache tag that every mutation of Watched films must revalidate. */
export const WATCHED_TAG = "watched";

/** Two rows at the widest grid (6 columns); narrower grids show fewer. */
export const RECENT_WATCHED_COUNT = 12;

function ownerId(): string {
  const id = process.env.OWNER_GITHUB_ID;
  if (!id) throw new Error("OWNER_GITHUB_ID is not set.");
  return id;
}

/** How many Watched films match the filters (all of them by default). */
export async function getWatchedCount(filters: WatchedFilters = DEFAULT_QUERY): Promise<number> {
  "use cache";
  cacheTag(WATCHED_TAG);
  cacheLife("days");

  return countWatched(db(), ownerId(), { liked: filters.liked, decade: filters.decade, genre: filters.genre });
}

/** One page of the public Watched list for a sort and filters; the first page renders on the server. */
export async function getWatchedPage(query: WatchedQuery, cursor: string | null): Promise<WatchedPage> {
  "use cache";
  cacheTag(WATCHED_TAG);
  cacheLife("days");

  return fetchWatchedPage(db(), ownerId(), query, cursor);
}

/** The decades and genres the filter chips offer. */
export async function getWatchedFacets(): Promise<WatchedFacets> {
  "use cache";
  cacheTag(WATCHED_TAG);
  cacheLife("days");

  return fetchWatchedFacets(db(), ownerId());
}

/** The most recent Watched films for the preview on `/`. */
export async function getRecentWatched(): Promise<WatchedCard[]> {
  "use cache";
  cacheTag(WATCHED_TAG);
  cacheLife("days");

  return (await fetchWatchedPage(db(), ownerId(), DEFAULT_QUERY, null, RECENT_WATCHED_COUNT)).items;
}
