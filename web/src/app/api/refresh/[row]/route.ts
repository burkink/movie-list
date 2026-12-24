// Refresh one recommendation row (spec §4, §8). The page calls this once per row, in parallel. It is
// a route handler because Next runs a browser's server actions one at a time: the second row would
// wait for the first, and so would Save and Not now.
import { revalidateTag } from "next/cache";

import { db } from "@/db";
import { filmTag, RECS_TAG } from "@/lib/cache-tags";
import { refreshForYou } from "@/lib/for-you-refresh";
import { refreshNewReleases } from "@/lib/new-releases-refresh";
import { requestRecommendations } from "@/lib/rec-api";
import { fetchLatestBatch, type RecSource } from "@/lib/recs-mutations";
import { NotOwnerError, requireOwner } from "@/lib/require-owner";
import { RefreshError, type RowName, type RowOutcome } from "@/lib/row-refresh";
import { findFilmRow, movieRecommendations, TmdbError } from "@/lib/tmdb";

/** Seconds: the API's 60 s timeout, plus TMDB and the database. */
export const maxDuration = 120;

type Row = { source: RecSource; refresh: (ownerId: string) => Promise<{ fetched: number[] }> };

const ROWS: Record<RowName, Row> = {
  "for-you": {
    source: "als",
    refresh: (ownerId) => refreshForYou(db(), ownerId, { recommend: requestRecommendations, film: findFilmRow }),
  },
  "new-releases": {
    source: "tmdb_new",
    refresh: (ownerId) =>
      refreshNewReleases(db(), ownerId, { recommendations: movieRecommendations, film: findFilmRow }, Math.random),
  },
};

function reasonFor(error: unknown): string {
  if (error instanceof RefreshError) return error.message;
  console.error("Refresh failed", error instanceof TmdbError ? error.message : error);
  return error instanceof TmdbError ? "TMDB didn't answer" : "something went wrong";
}

export async function POST(request: Request, { params }: RouteContext<"/api/refresh/[row]">) {
  // The session cookie is SameSite=Lax, so another site can't send it here; this refuses it outright.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return new Response(null, { status: 403 });
  try {
    await requireOwner();
  } catch (error) {
    if (!(error instanceof NotOwnerError)) throw error;
    return Response.json({ ok: false, reason: "only the Owner can do this" } satisfies RowOutcome, { status: 403 });
  }

  const { row: name } = await params;
  if (!Object.hasOwn(ROWS, name)) return new Response(null, { status: 404 });
  const { source, refresh } = ROWS[name as RowName];
  const ownerId = process.env.OWNER_GITHUB_ID!; // requireOwner() checked it is set

  let outcome: RowOutcome;
  try {
    const { fetched } = await refresh(ownerId);
    // Expire at once, so the next visit to the page waits for the new row (updateTag is for actions only).
    revalidateTag(RECS_TAG, { expire: 0 });
    for (const id of fetched) revalidateTag(filmTag(id), { expire: 0 }); // may be cached as not found
    outcome = { ok: true, row: (await fetchLatestBatch(db(), ownerId, source))! };
  } catch (error) {
    outcome = { ok: false, reason: reasonFor(error) };
  }
  return Response.json(outcome);
}
