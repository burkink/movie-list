import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { db } from "@/db";
import { RECS_TAG } from "@/lib/cache-tags";
import { fetchLatestBatch, type RecRow, type RecSource } from "@/lib/recs-mutations";

/** A row as everyone sees it: the latest Batch, or null before the first Refresh. */
export async function getRecRow(source: RecSource): Promise<RecRow | null> {
  "use cache";
  cacheTag(RECS_TAG);
  cacheLife("days");

  const ownerId = process.env.OWNER_GITHUB_ID;
  if (!ownerId) throw new Error("OWNER_GITHUB_ID is not set.");
  return fetchLatestBatch(db(), ownerId, source);
}
