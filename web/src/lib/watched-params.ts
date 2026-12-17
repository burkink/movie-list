// Sort and filter state of the Watched list, as it lives in the URL (spec §5, /watched).
// Pure functions only, so both server and client code can import them.

export const WATCHED_SORTS = ["recent", "year", "title"] as const;
export type WatchedSort = (typeof WATCHED_SORTS)[number];

export const SORT_LABELS: Record<WatchedSort, string> = {
  recent: "Recently watched",
  year: "Year",
  title: "Title",
};

export type WatchedFilters = {
  liked: boolean;
  decade: number | null;
  genre: string | null;
};

export type WatchedQuery = WatchedFilters & { sort: WatchedSort };

export const DEFAULT_QUERY: WatchedQuery = { sort: "recent", liked: false, decade: null, genre: null };

type RawParams = URLSearchParams | Record<string, string | string[] | undefined>;

function first(params: RawParams, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

/** Read sort and filters from the URL. Anything invalid falls back to the default. */
export function parseWatchedQuery(params: RawParams): WatchedQuery {
  const sort = first(params, "sort");
  const decadeText = first(params, "decade");
  const decade = decadeText && /^\d{4}$/.test(decadeText) ? Number(decadeText) : null;
  const genre = first(params, "genre")?.trim();
  return {
    sort: WATCHED_SORTS.includes(sort as WatchedSort) ? (sort as WatchedSort) : "recent",
    liked: first(params, "liked") === "1",
    decade: decade !== null && decade % 10 === 0 && decade >= 1870 && decade <= 2100 ? decade : null,
    genre: genre && genre.length <= 40 ? genre : null,
  };
}

/** The URL query for a view, leaving out defaults, in a stable key order. */
export function watchedQueryString(query: WatchedQuery): string {
  const params = new URLSearchParams();
  if (query.sort !== "recent") params.set("sort", query.sort);
  if (query.liked) params.set("liked", "1");
  if (query.decade !== null) params.set("decade", String(query.decade));
  if (query.genre) params.set("genre", query.genre);
  return params.toString();
}

export function watchedHref(query: WatchedQuery): string {
  const qs = watchedQueryString(query);
  return qs ? `/watched?${qs}` : "/watched";
}

export function filtersOf(query: WatchedQuery): WatchedFilters {
  return { liked: query.liked, decade: query.decade, genre: query.genre };
}

export function hasFilters(query: WatchedQuery): boolean {
  return query.liked || query.decade !== null || query.genre !== null;
}
