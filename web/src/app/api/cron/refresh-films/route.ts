// The daily job that keeps TMDB details under 6 months old (ticket 16). Vercel calls it on the
// schedule in vercel.json with CRON_SECRET as a bearer token. Schedules start switched off on previews.
import { createHash, timingSafeEqual } from "node:crypto";

import { revalidateTag } from "next/cache";

import { db } from "@/db";
import { RECS_TAG, STATS_TAG, WATCHED_TAG } from "@/lib/cache-tags";
import { refreshStaleFilms } from "@/lib/film-freshness";
import { findFilmRow } from "@/lib/tmdb";

/** Seconds: 200 films take well under a minute, and a slow TMDB is given up on after 10 failures. */
export const maxDuration = 300;

const digest = (text: string) => createHash("sha256").update(text).digest();

/** True for Vercel's own call. With no CRON_SECRET set, nobody gets in. */
function isCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const sent = request.headers.get("authorization");
  return Boolean(secret && sent && timingSafeEqual(digest(sent), digest(`Bearer ${secret}`)));
}

export async function GET(request: Request) {
  if (!isCron(request)) return new Response(null, { status: 401 });

  const report = await refreshStaleFilms(db(), findFilmRow);
  console.log("Film refresh", JSON.stringify(report));
  if (report.updated > 0) {
    // Film pages carry WATCHED_TAG too. Old details can show while the new page is built.
    for (const tag of [WATCHED_TAG, STATS_TAG, RECS_TAG]) revalidateTag(tag, "max");
  }
  return Response.json(report, { status: report.failed > 0 ? 500 : 200 });
}
