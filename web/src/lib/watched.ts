import "server-only";

import { and, count, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import { db } from "@/db";
import { userFilms } from "@/db/schema";
import { fetchWatchedPage, type WatchedCard, type WatchedPage } from "@/lib/watched-query";

/** Two rows at the widest grid (6 columns); narrower grids show fewer. */
export const RECENT_WATCHED_COUNT = 12;

/** Cache tag that every mutation of Watched films must revalidate. */
export const WATCHED_TAG = "watched";

function ownerId(): string {
  const id = process.env.OWNER_GITHUB_ID;
  if (!id) throw new Error("OWNER_GITHUB_ID is not set.");
  return id;
}

export async function getWatchedCount(): Promise<number> {
  "use cache";
  cacheTag(WATCHED_TAG);
  cacheLife("days");

  const [row] = await db()
    .select({ n: count() })
    .from(userFilms)
    .where(and(eq(userFilms.userId, ownerId()), eq(userFilms.status, "watched")));
  return row?.n ?? 0;
}

/** One page of the public Watched list; the first page renders on the server. */
export async function getWatchedPage(cursor: string | null): Promise<WatchedPage> {
  "use cache";
  cacheTag(WATCHED_TAG);
  cacheLife("days");

  return fetchWatchedPage(db(), ownerId(), cursor);
}

/** The most recent Watched films for the preview on `/`. */
export async function getRecentWatched(): Promise<WatchedCard[]> {
  "use cache";
  cacheTag(WATCHED_TAG);
  cacheLife("days");

  return (await fetchWatchedPage(db(), ownerId(), null, RECENT_WATCHED_COUNT)).items;
}
