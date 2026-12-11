import "server-only";

import { count, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import { db } from "@/db";
import { userFilms } from "@/db/schema";

/** Cache tag that every mutation of Watched films must revalidate. */
export const WATCHED_TAG = "watched";

export async function getWatchedCount(): Promise<number> {
  "use cache";
  cacheTag(WATCHED_TAG);
  cacheLife("days");

  const [row] = await db().select({ n: count() }).from(userFilms).where(eq(userFilms.status, "watched"));
  return row?.n ?? 0;
}
