"use server";

// The Owner's actions in 01 Recommendations: Refresh (ticket 11), and Save / Not now / Not
// interested on a card with Undo, plus the Dismissed drawer (ticket 12). Each row refreshes on its
// own: a row that fails keeps its previous Batch and says why, and the others still update.
// Card actions change only private data (Watchlist, Dismissals), so no public cache changes: a
// Refresh is the only thing that replaces a row (spec §5.3).
import { updateTag } from "next/cache";

import { db } from "@/db";
import { filmTag, RECS_TAG } from "@/lib/cache-tags";
import {
  dismiss,
  type DismissedFilm,
  fetchActedOn,
  fetchDismissed,
  fetchPriorState,
  parsePriorState,
  type PriorState,
  removeDismissal,
  restorePriorState,
} from "@/lib/dismissals";
import { RefreshError, refreshNewReleases } from "@/lib/new-releases-refresh";
import { type ActionResult, asOwner, InputError, tmdbIdOf } from "@/lib/owner-action";
import { fetchFilmRow, movieRecommendations, TmdbError } from "@/lib/tmdb";
import { saveToWatchlist } from "@/lib/watched-mutations";

export type CardAction = "save" | "snooze" | "never";
const CARD_ACTIONS: readonly string[] = ["save", "snooze", "never"];
const ALREADY_WATCHED = "You've already watched this film.";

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

/**
 * Save, Not now or Not interested on a Recommendation card. Returns the Film's state from before,
 * which Undo sends back.
 */
export async function actOnRecommendation(tmdbId: unknown, action: unknown): Promise<ActionResult<PriorState>> {
  return asOwner(async (ownerId) => {
    const id = tmdbIdOf(tmdbId);
    if (typeof action !== "string" || !CARD_ACTIONS.includes(action)) throw new InputError("Unknown action.");
    const database = db();
    const prior = await fetchPriorState(database, ownerId, id);
    if (action === "save") {
      if ((await saveToWatchlist(database, ownerId, id)) === "watched") throw new InputError(ALREADY_WATCHED);
    } else if (!(await dismiss(database, ownerId, id, action as "snooze" | "never"))) {
      throw new InputError(ALREADY_WATCHED);
    }
    return prior;
  });
}

/** Undo a card action: put the Film's Watchlist entry and Dismissal back exactly as they were. */
export async function undoRecommendationAction(tmdbId: unknown, prior: unknown): Promise<ActionResult<null>> {
  return asOwner(async (ownerId) => {
    const id = tmdbIdOf(tmdbId);
    const state = parsePriorState(prior);
    if (!state) throw new InputError("Can't undo that.");
    await restorePriorState(db(), ownerId, id, state);
    return null;
  });
}

/** Which of a row's Films the Owner has saved, watched or dismissed since: their view hides them. */
export async function getActedOn(tmdbIds: unknown): Promise<ActionResult<number[]>> {
  return asOwner(async (ownerId) => {
    if (!Array.isArray(tmdbIds) || tmdbIds.length > 100) throw new InputError("Too many films.");
    return fetchActedOn(db(), ownerId, tmdbIds.map(tmdbIdOf));
  });
}

/** The Dismissed drawer: current Snoozes and Not interested Films. */
export async function getDismissed(): Promise<ActionResult<DismissedFilm[]>> {
  return asOwner((ownerId) => fetchDismissed(db(), ownerId));
}

/** End a Dismissal from the drawer, so the Film can be recommended again. */
export async function endDismissal(tmdbId: unknown): Promise<ActionResult<null>> {
  return asOwner(async (ownerId) => {
    if (!(await removeDismissal(db(), ownerId, tmdbIdOf(tmdbId)))) throw new InputError("That film isn't dismissed any more.");
    return null;
  });
}
