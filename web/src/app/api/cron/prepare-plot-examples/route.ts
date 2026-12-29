// The daily job that prepares the example Plot searches again when the Plot index has changed
// (plot-search ticket 09). Most days it only reads the live index's version. Vercel calls it like
// refresh-films.
import { revalidateTag } from "next/cache";

import { db } from "@/db";
import { filmTag } from "@/lib/cache-tags";
import { isCron } from "@/lib/cron";
import { prepareExamples } from "@/lib/plot-examples";
import { findFilmRow } from "@/lib/tmdb";

/** Seconds: an example takes about 10, and at worst 6 of them wait 25 each for Gemini. */
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!isCron(request)) return new Response(null, { status: 401 });
  const ownerId = process.env.OWNER_GITHUB_ID;
  if (!ownerId || !process.env.GEMINI_API_KEY) {
    console.error("Plot examples: OWNER_GITHUB_ID or GEMINI_API_KEY is not set.");
    return new Response(null, { status: 503 });
  }

  const { fetched, ...report } = await prepareExamples(db(), ownerId, findFilmRow);
  console.log("Plot examples", JSON.stringify(report));
  for (const id of fetched) revalidateTag(filmTag(id), { expire: 0 }); // may be cached as not found
  return Response.json(report, { status: report.failed.length > 0 ? 500 : 200 });
}
