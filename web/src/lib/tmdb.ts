import "server-only";

import type { TmdbRecommendation } from "@/lib/new-releases";
import { filmRow, type FilmRow, searchHit, type SearchHit, type TmdbMovieDetails, type TmdbSearchResult } from "@/lib/tmdb-map";

const TMDB = "https://api.themoviedb.org/3";
const SEARCH_LIMIT = 8;

export class TmdbError extends Error {
  constructor(
    message: string,
    /** TMDB's HTTP status, when it answered. */
    readonly status?: number,
  ) {
    super(message);
    this.name = "TmdbError";
  }
}

/**
 * GET from TMDB on the server. Takes a v4 read token (TMDB_API_TOKEN) or a v3 key (TMDB_API_KEY).
 * Errors never include the URL, which can carry the v3 key.
 */
async function tmdbGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const token = process.env.TMDB_API_TOKEN;
  const key = process.env.TMDB_API_KEY;
  if (!token && !key) throw new TmdbError("TMDB is not configured (set TMDB_API_TOKEN or TMDB_API_KEY).");

  const url = new URL(`${TMDB}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (!token && key) url.searchParams.set("api_key", key);

  const res = await fetch(url, {
    headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new TmdbError(`TMDB ${path.split("?")[0]} answered ${res.status}.`, res.status);
  return (await res.json()) as T;
}

/** The first few TMDB matches for a title. */
export async function searchMovies(query: string): Promise<SearchHit[]> {
  const data = await tmdbGet<{ results?: TmdbSearchResult[] }>("/search/movie", {
    query,
    include_adult: "false",
    language: "en-US",
    page: "1",
  });
  return (data.results ?? []).slice(0, SEARCH_LIMIT).map(searchHit);
}

/** Full details with credits and videos, as a `films` row. */
export async function fetchFilmRow(tmdbId: number): Promise<FilmRow> {
  const details = await tmdbGet<TmdbMovieDetails>(`/movie/${tmdbId}`, {
    append_to_response: "credits,videos",
    language: "en-US",
  });
  return filmRow(details, new Date());
}

/** As fetchFilmRow, but null when TMDB doesn't have the film (any more). */
export async function findFilmRow(tmdbId: number): Promise<FilmRow | null> {
  try {
    return await fetchFilmRow(tmdbId);
  } catch (error) {
    if (error instanceof TmdbError && error.status === 404) return null;
    throw error;
  }
}

/** TMDB's recommendations for a film: the first page, about 20 films. */
export async function movieRecommendations(tmdbId: number): Promise<TmdbRecommendation[]> {
  const data = await tmdbGet<{ results?: TmdbRecommendation[] }>(`/movie/${tmdbId}/recommendations`, {
    language: "en-US",
    page: "1",
  });
  return data.results ?? [];
}
