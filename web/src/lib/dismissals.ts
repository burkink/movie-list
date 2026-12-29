// Dismissals and the Owner's actions on Recommendation cards (spec §5.3, ticket 12). Takes the
// database as an argument so tests run against PGlite. The Neon HTTP driver has no transactions,
// so every change that touches two tables is one statement.
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { dismissals, films, userFilms } from "@/db/schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export type DismissalKind = "snooze" | "never";

/** What the Owner has done with a Film. A Film is in one of these at a time. */
export type OwnerState = "watched" | "saved" | "dismissed";

/** How long "Not now" keeps a Film out of the rows. */
export const SNOOZE_DAYS = 90;

/**
 * A Film's Watchlist entry and Dismissal before an action, so Undo can put them back exactly.
 * Timestamps are ISO strings, so the state can travel to the browser and back.
 */
export type PriorState = {
  watchlistSince: string | null;
  dismissal: { kind: DismissalKind; until: string | null; since: string } | null;
};

/** A current Dismissal, for the Dismissed drawer. */
export type DismissedFilm = {
  tmdbId: number;
  title: string;
  year: number | null;
  posterPath: string | null;
  kind: DismissalKind;
  until: string | null;
};

const activeDismissal = sql`(${dismissals.kind} = 'never' or ${dismissals.until} > now())`;

export async function fetchPriorState(database: AnyPgDatabase, ownerId: string, tmdbId: number): Promise<PriorState> {
  const [[saved], [dismissal]] = await Promise.all([
    database
      .select({ since: userFilms.createdAt })
      .from(userFilms)
      .where(and(eq(userFilms.userId, ownerId), eq(userFilms.tmdbId, tmdbId), eq(userFilms.status, "watchlist"))),
    database
      .select({ kind: dismissals.kind, until: dismissals.until, since: dismissals.createdAt })
      .from(dismissals)
      .where(and(eq(dismissals.userId, ownerId), eq(dismissals.tmdbId, tmdbId))),
  ]);
  return {
    watchlistSince: saved ? saved.since.toISOString() : null,
    dismissal: dismissal
      ? { kind: dismissal.kind, until: dismissal.until?.toISOString() ?? null, since: dismissal.since.toISOString() }
      : null,
  };
}

/**
 * Snooze a Film for 90 days or mark it Not interested. A Film on the Watchlist leaves it in the
 * same statement (one state wins). Returns false, changing nothing, if the Film is watched.
 */
export async function dismiss(
  database: AnyPgDatabase,
  ownerId: string,
  tmdbId: number,
  kind: DismissalKind,
): Promise<boolean> {
  const until = kind === "snooze" ? sql`now() + make_interval(days => ${SNOOZE_DAYS})` : sql`null::timestamptz`;
  const result = await database.execute(sql`
    with unsave as (
      delete from ${userFilms}
      where user_id = ${ownerId} and tmdb_id = ${tmdbId} and status = 'watchlist'
    )
    insert into ${dismissals} (user_id, tmdb_id, kind, until)
    select ${ownerId}, ${tmdbId}, ${kind}::dismissal_kind, ${until}
    where not exists (
      select 1 from ${userFilms} where user_id = ${ownerId} and tmdb_id = ${tmdbId} and status = 'watched'
    )
    on conflict (user_id, tmdb_id) do update
      set kind = excluded.kind, until = excluded.until, created_at = now()
    returning tmdb_id`);
  return (result as unknown as { rows: unknown[] }).rows.length === 1;
}

/**
 * Undo: put a Film's Watchlist entry and Dismissal back as they were, in one statement. A Film
 * that has been watched since keeps its Watched row; only Watchlist rows are touched.
 */
export async function restorePriorState(
  database: AnyPgDatabase,
  ownerId: string,
  tmdbId: number,
  prior: PriorState,
): Promise<void> {
  const watchlist = prior.watchlistSince
    ? sql`insert into ${userFilms} (user_id, tmdb_id, status, created_at, updated_at)
          values (${ownerId}, ${tmdbId}, 'watchlist', ${prior.watchlistSince}::timestamptz, ${prior.watchlistSince}::timestamptz)
          on conflict (user_id, tmdb_id) do nothing`
    : sql`delete from ${userFilms} where user_id = ${ownerId} and tmdb_id = ${tmdbId} and status = 'watchlist'`;
  const d = prior.dismissal;
  const dismissal = d
    ? sql`insert into ${dismissals} (user_id, tmdb_id, kind, until, created_at)
          values (${ownerId}, ${tmdbId}, ${d.kind}::dismissal_kind, ${d.until}::timestamptz, ${d.since}::timestamptz)
          on conflict (user_id, tmdb_id) do update
            set kind = excluded.kind, until = excluded.until, created_at = excluded.created_at`
    : sql`delete from ${dismissals} where user_id = ${ownerId} and tmdb_id = ${tmdbId}`;
  await database.execute(sql`with w as (${watchlist}), d as (${dismissal}) select 1`);
}

/** End a Dismissal from the Dismissed drawer. False if there was none. */
export async function removeDismissal(database: AnyPgDatabase, ownerId: string, tmdbId: number): Promise<boolean> {
  const rows = await database
    .delete(dismissals)
    .where(and(eq(dismissals.userId, ownerId), eq(dismissals.tmdbId, tmdbId)))
    .returning({ tmdbId: dismissals.tmdbId });
  return rows.length === 1;
}

/** Every Film the Owner has dismissed for now or for good: rows and Plot searches leave these out. */
export async function fetchDismissedIds(database: AnyPgDatabase, ownerId: string): Promise<number[]> {
  const rows = await database
    .select({ tmdbId: dismissals.tmdbId })
    .from(dismissals)
    .where(and(eq(dismissals.userId, ownerId), activeDismissal));
  return rows.map((r) => r.tmdbId);
}

/** Current Snoozes and Not interested Films, most recent first. Expired Snoozes are left out. */
export async function fetchDismissed(database: AnyPgDatabase, ownerId: string): Promise<DismissedFilm[]> {
  const rows = await database
    .select({
      tmdbId: films.tmdbId,
      title: films.title,
      year: films.year,
      posterPath: films.posterPath,
      kind: dismissals.kind,
      until: dismissals.until,
    })
    .from(dismissals)
    .innerJoin(films, eq(films.tmdbId, dismissals.tmdbId))
    .where(and(eq(dismissals.userId, ownerId), activeDismissal))
    .orderBy(desc(dismissals.createdAt), films.title);
  return rows.map((r) => ({ ...r, until: r.until?.toISOString() ?? null }));
}

/** What the Owner has done with each of these Films. Those they haven't acted on are left out. */
export async function fetchOwnerStates(
  database: AnyPgDatabase,
  ownerId: string,
  tmdbIds: number[],
): Promise<Map<number, OwnerState>> {
  if (tmdbIds.length === 0) return new Map();
  const [owned, dismissed] = await Promise.all([
    database
      .select({ tmdbId: userFilms.tmdbId, status: userFilms.status })
      .from(userFilms)
      .where(and(eq(userFilms.userId, ownerId), inArray(userFilms.tmdbId, tmdbIds))),
    database
      .select({ tmdbId: dismissals.tmdbId })
      .from(dismissals)
      .where(and(eq(dismissals.userId, ownerId), inArray(dismissals.tmdbId, tmdbIds), activeDismissal)),
  ]);
  return new Map<number, OwnerState>([
    ...dismissed.map((r) => [r.tmdbId, "dismissed"] as const),
    ...owned.map((r) => [r.tmdbId, r.status === "watched" ? "watched" : "saved"] as const),
  ]);
}

/**
 * Of these Films, the ones the Owner has acted on since they were recommended: watched, saved
 * or currently dismissed. The Owner's view of a row hides them until the next Refresh.
 */
export async function fetchActedOn(database: AnyPgDatabase, ownerId: string, tmdbIds: number[]): Promise<number[]> {
  const states = await fetchOwnerStates(database, ownerId, tmdbIds);
  return tmdbIds.filter((id) => states.has(id));
}

const isIso = (v: unknown): v is string => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));

/** Check a PriorState that came back from the browser for Undo. Null if it isn't one. */
export function parsePriorState(raw: unknown): PriorState | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { watchlistSince, dismissal } = raw as Record<string, unknown>;
  if (watchlistSince !== null && !isIso(watchlistSince)) return null;
  if (dismissal === null) return { watchlistSince, dismissal: null };
  if (typeof dismissal !== "object" || dismissal === undefined) return null;
  const { kind, until, since } = dismissal as Record<string, unknown>;
  if (!isIso(since)) return null;
  if (kind === "never" && until === null) return { watchlistSince, dismissal: { kind, until: null, since } };
  if (kind === "snooze" && isIso(until)) return { watchlistSince, dismissal: { kind, until, since } };
  return null;
}
