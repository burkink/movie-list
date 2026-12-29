"use server";

// The Owner's actions on Recommendation cards and Plot matches: Save / Not now / Not interested with
// Undo, plus the Dismissed drawer (ticket 12). They change only private data (Watchlist, Dismissals), so
// no public cache changes: a Refresh is the only thing that replaces a row (spec §5.3). Refresh
// itself is a route handler, `/api/refresh/[row]`.
import { db } from "@/db";
import {
  dismiss,
  type DismissedFilm,
  fetchActedOn,
  fetchDismissed,
  fetchOwnerStates,
  fetchPriorState,
  type OwnerState,
  parsePriorState,
  type PriorState,
  removeDismissal,
  restorePriorState,
} from "@/lib/dismissals";
import { type ActionResult, asOwner, InputError, tmdbIdOf } from "@/lib/owner-action";
import { saveToWatchlist } from "@/lib/watched-mutations";

export type CardAction = "save" | "snooze" | "never";
const CARD_ACTIONS: readonly string[] = ["save", "snooze", "never"];
const ALREADY_WATCHED = "You've already watched this film.";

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

/**
 * What the Owner has done with each of these Plot matches. It is asked for here, not sent with the
 * search, so the public answer never holds anything about the Watchlist or Dismissals.
 */
export async function getOwnerStates(tmdbIds: unknown): Promise<ActionResult<Record<number, OwnerState>>> {
  return asOwner(async (ownerId) => {
    if (!Array.isArray(tmdbIds) || tmdbIds.length > 100) throw new InputError("Too many films.");
    return Object.fromEntries(await fetchOwnerStates(db(), ownerId, tmdbIds.map(tmdbIdOf)));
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
