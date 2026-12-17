// Display helpers for Film details. Pure, so they are unit-tested.

/** 113 → "1 h 53 min", 45 → "45 min". */
export function formatRuntime(minutes: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "2026-10-19" → "19 Oct 2026", independent of the server's time zone. */
export function formatWatchDate(isoDate: string | null): string | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** TMDB's 0–10 average with one decimal, or null when there are no votes. */
export function formatScore(voteAverage: number | null): string | null {
  return voteAverage && voteAverage > 0 ? voteAverage.toFixed(1) : null;
}

/** A meta description: the overview cut at a word boundary to about 160 characters. */
export function describeFilm(title: string, year: number | null, overview: string | null): string {
  const fallback = `${title}${year ? ` (${year})` : ""} on Movie List.`;
  if (!overview) return fallback;
  if (overview.length <= 160) return overview;
  const cut = overview.slice(0, 157);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 100 ? cut.lastIndexOf(" ") : 157)}…`;
}
