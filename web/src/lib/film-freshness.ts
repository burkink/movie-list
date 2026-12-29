// Keeps every Film's TMDB details under 6 months old, as TMDB's terms require (spec §15, ticket
// 16). Takes the database and TMDB as arguments, so tests run without either.
import { asc, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { films } from "@/db/schema";
import type { FetchFilm } from "@/lib/row-refresh";
import { upsertFilm } from "@/lib/watched-mutations";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export const FRESHNESS = {
  /** Films in one daily run. Plot search can store up to 21,500, and a month of runs must cover them all. */
  perRun: 800,
  /** Requests at a time: TMDB allows about 40 a second. */
  concurrency: 3,
  /** After this many failures TMDB is probably down, and tomorrow's run carries on. */
  maxFailures: 10,
} as const;

/** Details older than this are fetched again. SQL, like the other dates, so the database's clock decides. */
export const isStale = sql`${films.fetchedAt} <= now() - interval '5 months'`;

/** Two weeks of daily runs should have refreshed a Film by now: something needs the Owner. */
const isOverdue = sql`${films.fetchedAt} <= now() - interval '5 months 14 days'`;

export type FreshnessReport = {
  /** Films older than 5 months when the run started, including any beyond this run's share. */
  due: number;
  updated: number;
  /** Films TMDB no longer has. They keep their old details. */
  gone: { tmdbId: number; title: string }[];
  failed: number;
};

/** Fetch the details of the oldest stale Films again. Only `films` rows change, never the Owner's data. */
export async function refreshStaleFilms(
  database: AnyPgDatabase,
  fetchFilm: FetchFilm,
  { perRun, concurrency, maxFailures }: { perRun: number; concurrency: number; maxFailures: number } = FRESHNESS,
): Promise<FreshnessReport> {
  const [{ due }] = await database.select({ due: sql<number>`count(*)::int` }).from(films).where(isStale);
  const queue = await database
    .select({ tmdbId: films.tmdbId, title: films.title })
    .from(films)
    .where(isStale)
    .orderBy(asc(films.fetchedAt), asc(films.tmdbId))
    .limit(perRun);

  const report: FreshnessReport = { due, updated: 0, gone: [], failed: 0 };
  async function worker() {
    while (report.failed < maxFailures) {
      const film = queue.shift();
      if (!film) return;
      try {
        const row = await fetchFilm(film.tmdbId);
        if (row) {
          await upsertFilm(database, row);
          report.updated += 1;
        } else report.gone.push(film);
      } catch (error) {
        report.failed += 1;
        console.error(`Film refresh: ${film.tmdbId} failed.`, error instanceof Error ? error.message : error);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return report;
}

/** Films the daily run should have refreshed by now, for the Owner's note on the main page. */
export async function fetchOverdueFilms(database: AnyPgDatabase): Promise<{ tmdbId: number; title: string }[]> {
  return database
    .select({ tmdbId: films.tmdbId, title: films.title })
    .from(films)
    .where(isOverdue)
    .orderBy(asc(films.fetchedAt), asc(films.tmdbId));
}
