// 03 Stats (spec §6.3): reads the stats views, filtered to the Owner. Takes the database as an
// argument so tests can run it against PGlite.
import { asc, desc, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { statsDecades, statsDirectors, statsGenres, statsWatchedPerMonth } from "@/db/schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export const TOP_DIRECTORS = 10;

/** One bar: a label, how many Watched films, and how many of them are Liked. */
export type StatsBar = { label: string; films: number; liked: number };

export type MonthCount = { month: string; films: number; liked: number }; // month as "YYYY-MM"

export type Stats = {
  months: MonthCount[];
  /** Dated films before STATS_FROM_MONTH, left out of `months`. */
  earlier: number;
  genres: StatsBar[];
  decades: StatsBar[];
  directors: StatsBar[];
};

/** Dated watch history starts here (spec §6.3); earlier dates are counted but not charted. */
export const STATS_FROM_MONTH = "2025-04";

/**
 * Every month from `from` through `through` (both "YYYY-MM"), with zero for months without
 * films, so gaps show as gaps rather than vanishing. Data later than `through` extends the range;
 * data before `from` is left out (count it with `countBefore`).
 */
export function fillMonths(rows: MonthCount[], from: string, through: string): MonthCount[] {
  const kept = rows.filter((r) => r.month >= from);
  if (kept.length === 0) return [];
  const byMonth = new Map(kept.map((r) => [r.month, r]));
  const lastData = kept.map((r) => r.month).sort().at(-1)!;
  const last = lastData > through ? lastData : through;
  const out: MonthCount[] = [];
  let [y, m] = from.split("-").map(Number);
  for (let guard = 0; guard < 1200; guard++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ month: key, films: byMonth.get(key)?.films ?? 0, liked: byMonth.get(key)?.liked ?? 0 });
    if (key >= last) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Films dated before `from`, which the monthly chart leaves out. */
export function countBefore(rows: MonthCount[], from: string): number {
  return rows.filter((r) => r.month < from).reduce((sum, r) => sum + r.films, 0);
}

export async function fetchStats(database: AnyPgDatabase, ownerId: string, through: string): Promise<Stats> {
  const [months, genres, decades, directors] = await Promise.all([
    database
      .select({ month: statsWatchedPerMonth.month, films: statsWatchedPerMonth.films, liked: statsWatchedPerMonth.liked })
      .from(statsWatchedPerMonth)
      .where(eq(statsWatchedPerMonth.userId, ownerId)),
    database
      .select({ label: statsGenres.genre, films: statsGenres.films, liked: statsGenres.liked })
      .from(statsGenres)
      .where(eq(statsGenres.userId, ownerId))
      .orderBy(desc(statsGenres.films), desc(statsGenres.liked), asc(statsGenres.genre)),
    database
      .select({ decade: statsDecades.decade, films: statsDecades.films, liked: statsDecades.liked })
      .from(statsDecades)
      .where(eq(statsDecades.userId, ownerId))
      .orderBy(asc(statsDecades.decade)),
    database
      .select({ label: statsDirectors.director, films: statsDirectors.films, liked: statsDirectors.liked })
      .from(statsDirectors)
      .where(eq(statsDirectors.userId, ownerId))
      .orderBy(desc(statsDirectors.films), desc(statsDirectors.liked), asc(statsDirectors.director))
      .limit(TOP_DIRECTORS),
  ]);

  const monthRows = months.map((r) => ({ month: String(r.month).slice(0, 7), films: r.films, liked: r.liked }));
  return {
    months: fillMonths(monthRows, STATS_FROM_MONTH, through),
    earlier: countBefore(monthRows, STATS_FROM_MONTH),
    genres,
    decades: decades.map((d) => ({ label: `${d.decade}s`, films: d.films, liked: d.liked })),
    directors,
  };
}
