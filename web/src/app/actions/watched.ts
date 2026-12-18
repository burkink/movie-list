"use server";

// The Owner's server actions for ⌘K search, Watched films (ticket 08) and the Watchlist (ticket 09). Every action checks
// requireOwner() before anything else, so Visitors can't spend the TMDB key or touch the data.
// Writes update the cache tags, so the Owner sees the change at once and everyone else on their
// next request.
import { updateTag } from "next/cache";

import { db } from "@/db";
import { filmTag, STATS_TAG, WATCHED_TAG } from "@/lib/cache-tags";
import { NotOwnerError, requireOwner } from "@/lib/require-owner";
import { fetchFilmRow, searchMovies, TmdbError } from "@/lib/tmdb";
import type { SearchHit } from "@/lib/tmdb-map";
import { latestWatchDate, validateWatchedInput } from "@/lib/watched-input";
import {
  addWatched,
  fetchStatuses,
  fetchWatchedEntry,
  fetchWatchlist,
  type FilmStatus,
  removeFromWatchlist,
  removeWatched,
  saveToWatchlist,
  updateWatched,
  upsertFilm,
  type WatchedEntry,
  type WatchlistCard,
} from "@/lib/watched-mutations";

export type ActionResult<T> = { ok: true; value: T } | { ok: false; error: string };
export type SearchResult = SearchHit & { status: FilmStatus | null };

const QUERY_MAX = 100;

class InputError extends Error {}

/** Runs `fn` for the Owner only, turning expected failures into a message for the UI. */
async function asOwner<T>(fn: (ownerId: string) => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireOwner();
    const ownerId = process.env.OWNER_GITHUB_ID!; // requireOwner() checked it is set
    return { ok: true, value: await fn(ownerId) };
  } catch (error) {
    if (error instanceof NotOwnerError || error instanceof InputError) return { ok: false, error: error.message };
    if (error instanceof TmdbError) {
      console.error(error.message);
      return { ok: false, error: "TMDB didn't answer. Please try again." };
    }
    console.error("Watched action failed", error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

function tmdbIdOf(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 999_999_999) {
    throw new InputError("That isn't a TMDB film.");
  }
  return value;
}

function inputOf(raw: unknown) {
  const checked = validateWatchedInput(raw, latestWatchDate());
  if (!checked.ok) throw new InputError(checked.error);
  return checked.value;
}

function refresh(tmdbId: number) {
  updateTag(WATCHED_TAG);
  updateTag(STATS_TAG);
  updateTag(filmTag(tmdbId));
}

/** TMDB search, with the Owner's status for each hit. */
export async function searchFilms(query: unknown): Promise<ActionResult<SearchResult[]>> {
  return asOwner(async (ownerId) => {
    const q = typeof query === "string" ? query.trim().slice(0, QUERY_MAX) : "";
    if (!q) return [];
    const hits = await searchMovies(q);
    const statuses = await fetchStatuses(
      db(),
      ownerId,
      hits.map((h) => h.tmdbId),
    );
    return hits.map((h) => ({ ...h, status: statuses.get(h.tmdbId) ?? null }));
  });
}

/** The edit form's current values, including the private comment. */
export async function getWatchedEntry(tmdbId: unknown): Promise<ActionResult<WatchedEntry>> {
  return asOwner(async (ownerId) => {
    const entry = await fetchWatchedEntry(db(), ownerId, tmdbIdOf(tmdbId));
    if (!entry) throw new InputError("That film isn't in Watched any more.");
    return entry;
  });
}

/**
 * Mark a TMDB film watched. If it already is, nothing changes and the result says "exists", so
 * the UI can open Edit instead.
 */
export async function addWatchedFilm(tmdbId: unknown, raw: unknown): Promise<ActionResult<"added" | "exists">> {
  return asOwner(async (ownerId) => {
    const id = tmdbIdOf(tmdbId);
    const input = inputOf(raw);
    const database = db();
    if (await fetchWatchedEntry(database, ownerId, id)) return "exists";
    await upsertFilm(database, await fetchFilmRow(id));
    const outcome = await addWatched(database, ownerId, id, input);
    if (outcome === "added") refresh(id);
    return outcome;
  });
}

export async function updateWatchedFilm(tmdbId: unknown, raw: unknown): Promise<ActionResult<WatchedEntry>> {
  return asOwner(async (ownerId) => {
    const id = tmdbIdOf(tmdbId);
    const input = inputOf(raw);
    if (!(await updateWatched(db(), ownerId, id, input))) throw new InputError("That film isn't in Watched any more.");
    refresh(id);
    return (await fetchWatchedEntry(db(), ownerId, id))!;
  });
}

export async function removeWatchedFilm(tmdbId: unknown): Promise<ActionResult<null>> {
  return asOwner(async (ownerId) => {
    const id = tmdbIdOf(tmdbId);
    if (!(await removeWatched(db(), ownerId, id))) throw new InputError("That film isn't in Watched any more.");
    refresh(id);
    return null;
  });
}

/** The Owner's Watchlist. Loaded by the Owner's browser only, so it never reaches cached HTML. */
export async function getWatchlist(): Promise<ActionResult<WatchlistCard[]>> {
  return asOwner((ownerId) => fetchWatchlist(db(), ownerId));
}

/**
 * Save a TMDB film to the Watchlist. A film already watched is refused; one already saved is left
 * as it is. Neither calls TMDB.
 */
export async function saveFilm(tmdbId: unknown): Promise<ActionResult<"saved" | "already-saved">> {
  return asOwner(async (ownerId) => {
    const id = tmdbIdOf(tmdbId);
    const database = db();
    const status = (await fetchStatuses(database, ownerId, [id])).get(id);
    if (status?.status === "watched") throw new InputError("You've already watched this film.");
    if (status?.status === "watchlist") return "already-saved";
    await upsertFilm(database, await fetchFilmRow(id));
    updateTag(filmTag(id)); // its film page may have been cached before the details were stored
    const outcome = await saveToWatchlist(database, ownerId, id);
    if (outcome === "watched") throw new InputError("You've already watched this film.");
    return outcome;
  });
}

/** Take a film off the Watchlist. Nothing public shows the Watchlist, so no cache changes. */
export async function unsaveFilm(tmdbId: unknown): Promise<ActionResult<null>> {
  return asOwner(async (ownerId) => {
    if (!(await removeFromWatchlist(db(), ownerId, tmdbIdOf(tmdbId)))) {
      throw new InputError("That film isn't on the Watchlist any more.");
    }
    return null;
  });
}
