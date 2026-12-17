// Pure mapping from TMDB responses to our rows. Mirrors ml/src/movie_recs/legacy.py, so films added
// on the site look exactly like the imported ones.

export const TOP_CAST = 10;

type Named = { name?: string | null; english_name?: string | null };
type Video = { site?: string; key?: string; type?: string; official?: boolean };
type CrewMember = Named & { job?: string; department?: string };
type CastMember = Named & { order?: number };

/** TMDB `/movie/{id}?append_to_response=credits,videos`, the fields we read. */
export type TmdbMovieDetails = {
  id: number;
  imdb_id?: string | null;
  title?: string | null;
  original_title?: string | null;
  release_date?: string | null;
  overview?: string | null;
  poster_path?: string | null;
  genres?: Named[] | null;
  production_countries?: Named[] | null;
  spoken_languages?: Named[] | null;
  runtime?: number | null;
  vote_average?: number | null;
  revenue?: number | null;
  credits?: { cast?: CastMember[] | null; crew?: CrewMember[] | null } | null;
  videos?: { results?: Video[] | null } | null;
};

/** One TMDB `/search/movie` result, the fields we read. */
export type TmdbSearchResult = {
  id: number;
  title?: string | null;
  original_title?: string | null;
  release_date?: string | null;
  poster_path?: string | null;
};

/** A `films` row, as Drizzle inserts it. */
export type FilmRow = {
  tmdbId: number;
  imdbId: string | null;
  title: string;
  originalTitle: string | null;
  year: number | null;
  releaseDate: string | null;
  overview: string | null;
  posterPath: string | null;
  trailerKey: string | null;
  genres: string[];
  directors: string[];
  writers: string[];
  topCast: string[];
  countries: string[];
  languages: string[];
  runtime: number | null;
  voteAverage: number | null;
  revenue: number | null;
  fetchedAt: Date;
};

function names(items: Named[] | null | undefined, key: "name" | "english_name" = "name"): string[] {
  const seen: string[] = [];
  for (const item of items ?? []) {
    const value = item[key];
    if (value && !seen.includes(value)) seen.push(value);
  }
  return seen;
}

/** The best YouTube trailer: official trailers first, then any trailer, then a teaser. */
export function pickTrailerKey(videos: Video[] | null | undefined): string | null {
  const kind = (v: Video) => (v.type === "Trailer" ? 0 : 1);
  const candidates = (videos ?? [])
    .filter((v) => v.site === "YouTube" && v.key && (v.type === "Trailer" || v.type === "Teaser"))
    .sort((a, b) => kind(a) - kind(b) || Number(!a.official) - Number(!b.official));
  return candidates[0]?.key ?? null;
}

/** "2025-06-20" → the same string; anything else (TMDB sends "" for unknown) → null. */
export function parseReleaseDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : value;
}

export function filmRow(details: TmdbMovieDetails, fetchedAt: Date): FilmRow {
  const crew = details.credits?.crew ?? [];
  const cast = [...(details.credits?.cast ?? [])].sort((a, b) => (a.order ?? 1e6) - (b.order ?? 1e6));
  const releaseDate = parseReleaseDate(details.release_date);
  return {
    tmdbId: details.id,
    imdbId: details.imdb_id || null,
    title: details.title || details.original_title || "",
    originalTitle: details.original_title ?? null,
    year: releaseDate ? Number(releaseDate.slice(0, 4)) : null,
    releaseDate,
    overview: details.overview || null,
    posterPath: details.poster_path ?? null,
    trailerKey: pickTrailerKey(details.videos?.results),
    genres: names(details.genres),
    directors: names(crew.filter((c) => c.job === "Director")),
    writers: names(crew.filter((c) => c.department === "Writing")),
    topCast: names(cast.slice(0, TOP_CAST)),
    countries: names(details.production_countries),
    languages: names(details.spoken_languages, "english_name"),
    runtime: details.runtime || null, // TMDB uses 0 for unknown
    voteAverage: details.vote_average || null,
    revenue: details.revenue || null,
    fetchedAt,
  };
}

/** A search result for the palette. */
export type SearchHit = { tmdbId: number; title: string; year: number | null; posterPath: string | null };

export function searchHit(r: TmdbSearchResult): SearchHit {
  const date = parseReleaseDate(r.release_date);
  return {
    tmdbId: r.id,
    title: r.title || r.original_title || "Untitled",
    year: date ? Number(date.slice(0, 4)) : null,
    posterPath: r.poster_path ?? null,
  };
}
