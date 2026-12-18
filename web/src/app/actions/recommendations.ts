"use server";

// The Owner's Refresh for 01 Recommendations (ticket 11). Each row refreshes on its own: a row
// that fails keeps its previous Batch and says why, and the others still update (spec §4).
import { updateTag } from "next/cache";

import { db } from "@/db";
import { filmTag, RECS_TAG } from "@/lib/cache-tags";
import { RefreshError, refreshNewReleases } from "@/lib/new-releases-refresh";
import { type ActionResult, asOwner } from "@/lib/owner-action";
import { fetchFilmRow, movieRecommendations, TmdbError } from "@/lib/tmdb";

/** A row's result. On failure, `reason` completes "Couldn't refresh New releases: …". */
export type RowOutcome = { ok: true; count: number } | { ok: false; reason: string };

function failure(error: unknown): RowOutcome {
  if (error instanceof RefreshError) return { ok: false, reason: error.message };
  console.error("Refresh failed", error instanceof TmdbError ? error.message : error);
  return { ok: false, reason: error instanceof TmdbError ? "TMDB didn't answer" : "something went wrong" };
}

/** Refresh every recommendation row. For now that is New releases; For you joins in ticket 15. */
export async function refreshRecommendations(): Promise<ActionResult<{ newReleases: RowOutcome }>> {
  return asOwner(async (ownerId) => {
    let newReleases: RowOutcome;
    try {
      const { tmdbIds, fetched } = await refreshNewReleases(
        db(),
        ownerId,
        { recommendations: movieRecommendations, filmRow: fetchFilmRow },
        Math.random,
      );
      updateTag(RECS_TAG);
      for (const id of fetched) updateTag(filmTag(id)); // their pages may have been cached as not found
      newReleases = { ok: true, count: tmdbIds.length };
    } catch (error) {
      newReleases = failure(error);
    }
    return { newReleases };
  });
}
