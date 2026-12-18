// "refreshed X ago" for the recommendation rows. Cached pages can be days old, so the browser
// works out the relative time; the server renders the date.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "18 Dec 2026", in UTC so the server and the browser agree. */
export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "just now", "5 minutes ago", "3 hours ago", "yesterday", "4 days ago", or "on 18 Dec 2026". */
export function timeAgo(iso: string, now: number | null): string {
  if (now === null) return `on ${formatDay(iso)}`;
  const age = Math.max(0, now - Date.parse(iso));
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (age < MINUTE) return "just now";
  if (age < HOUR) return plural(Math.floor(age / MINUTE), "minute");
  if (age < DAY) return plural(Math.floor(age / HOUR), "hour");
  if (age < 2 * DAY) return "yesterday";
  if (age < 14 * DAY) return plural(Math.floor(age / DAY), "day");
  return `on ${formatDay(iso)}`;
}
