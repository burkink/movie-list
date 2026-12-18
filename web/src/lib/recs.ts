import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { db } from "@/db";
import { RECS_TAG } from "@/lib/cache-tags";
import { fetchLatestBatch, type RecRow } from "@/lib/recs-mutations";

/** The New-releases row everyone sees: the latest Batch, or null before the first Refresh. */
export async function getNewReleases(): Promise<RecRow | null> {
  "use cache";
  cacheTag(RECS_TAG);
  cacheLife("days");

  const ownerId = process.env.OWNER_GITHUB_ID;
  if (!ownerId) throw new Error("OWNER_GITHUB_ID is not set.");
  return fetchLatestBatch(db(), ownerId, "tmdb_new");
}
