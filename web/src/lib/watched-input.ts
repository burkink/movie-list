// The Owner's verdict on a Watched film, validated the same way in the form and the server action.

export const COMMENT_MAX = 5000;
const EARLIEST = "1888-01-01"; // the oldest surviving film

export type WatchedInput = {
  liked: boolean;
  /** "YYYY-MM-DD", or null when the Owner leaves the date empty. */
  watchedOn: string | null;
  comment: string | null;
};

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

/** Today in the browser's time zone, as "YYYY-MM-DD" (the date field's default). */
export function localToday(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/**
 * Checks untrusted input. `latest` is the last allowed watch date: the server passes tomorrow in
 * UTC, so "today" anywhere in the world is accepted.
 */
export function validateWatchedInput(raw: unknown, latest: string): Validated<WatchedInput> {
  if (typeof raw !== "object" || raw === null) return { ok: false, error: "Nothing to save." };
  const { liked, watchedOn, comment } = raw as Record<string, unknown>;

  if (typeof liked !== "boolean") return { ok: false, error: "Liked must be yes or no." };

  let date: string | null = null;
  if (watchedOn !== null && watchedOn !== undefined && watchedOn !== "") {
    if (typeof watchedOn !== "string" || !isIsoDate(watchedOn)) return { ok: false, error: "That date isn't valid." };
    if (watchedOn < EARLIEST || watchedOn > latest) return { ok: false, error: "That date is out of range." };
    date = watchedOn;
  }

  let note: string | null = null;
  if (comment !== null && comment !== undefined) {
    if (typeof comment !== "string") return { ok: false, error: "The comment must be text." };
    const trimmed = comment.trim();
    if (trimmed.length > COMMENT_MAX) return { ok: false, error: `Keep the comment under ${COMMENT_MAX} characters.` };
    note = trimmed || null;
  }

  return { ok: true, value: { liked, watchedOn: date, comment: note } };
}

/** Tomorrow in UTC, the latest date `validateWatchedInput` accepts on the server. */
export function latestWatchDate(now = new Date()): string {
  return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
