import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { db } from "@/db";
import { fetchStats, type Stats } from "@/lib/stats-query";
import { WATCHED_TAG } from "@/lib/watched";

/** Cache tag for 03 Stats; Watched mutations revalidate it together with WATCHED_TAG (spec §8). */
export const STATS_TAG = "stats";

/** The four 03 Stats charts' data, for the Owner's Watched films. */
export async function getStats(): Promise<Stats> {
  "use cache";
  cacheTag(WATCHED_TAG, STATS_TAG);
  cacheLife("days");

  const owner = process.env.OWNER_GITHUB_ID;
  if (!owner) throw new Error("OWNER_GITHUB_ID is not set.");
  // The monthly chart runs to the current month, so recent quiet months show as zero.
  const through = new Date().toISOString().slice(0, 7);
  return fetchStats(db(), owner, through);
}
