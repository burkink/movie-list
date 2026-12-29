// The site-wide limits on Plot search (plot-search spec §7). Takes the database as an argument so
// tests run against PGlite. The database's clock decides, and nothing about the search is stored.
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { plotSearchUsage } from "@/db/schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

export const PLOT_LIMITS = {
  /** Searches a day, by everyone together. */
  perDay: 400,
  /** Of those, the ones only the Owner can use. */
  reservedForOwner: 50,
  /** Seconds between two Visitor searches, all Visitors together. */
  visitorGap: 60,
} as const;

export type Refusal =
  | { reason: "too-soon"; waitSeconds: number }
  /** `reopensAt` is an ISO timestamp: the next midnight Pacific time. */
  | { reason: "day-used-up"; reopensAt: string };

/** Google resets its daily quota at midnight Pacific time, so the day here ends then too. */
const today = sql`(now() at time zone 'America/Los_Angeles')::date`;

/** Null if the search may go ahead, and it has then been counted. Otherwise why it may not. */
export async function countSearch(database: AnyPgDatabase, isOwner: boolean): Promise<Refusal | null> {
  const { perDay, reservedForOwner, visitorGap } = PLOT_LIMITS;
  const [visitor, owner] = isOwner ? [0, 1] : [1, 0];
  const gap = sql`make_interval(secs => ${visitorGap})`;
  // One statement checks and counts. A second search arriving meanwhile waits for the row and then
  // sees the new counts. If the day changed while it waited, the later day stays.
  const sameDay = sql`usage.day >= excluded.day`;
  const underDay = isOwner
    ? sql`usage.visitor_searches + usage.owner_searches < ${perDay}`
    : sql`(usage.visitor_searches < ${perDay - reservedForOwner}
        and usage.visitor_searches + usage.owner_searches < ${perDay})`;
  const minuteIsOver = isOwner
    ? sql`true`
    : sql`(usage.last_visitor_search_at is null or usage.last_visitor_search_at <= now() - ${gap})`;

  const counted = await database.execute(sql`
    insert into ${plotSearchUsage} as usage (id, day, visitor_searches, owner_searches, last_visitor_search_at)
    values (1, ${today}, ${visitor}, ${owner}, case when ${isOwner} then null else now() end)
    on conflict (id) do update set
      day = greatest(usage.day, excluded.day),
      visitor_searches = case when ${sameDay} then usage.visitor_searches else 0 end + excluded.visitor_searches,
      owner_searches = case when ${sameDay} then usage.owner_searches else 0 end + excluded.owner_searches,
      last_visitor_search_at = coalesce(excluded.last_visitor_search_at, usage.last_visitor_search_at)
    where (not ${sameDay} or ${underDay}) and ${minuteIsOver}
    returning id`);
  if ((counted as unknown as { rows: unknown[] }).rows.length === 1) return null;

  // Refused. The reason needs a second look; if a limit ended in between, the wait is one second.
  const state = await database.execute(sql`
    select
      usage.day >= ${today} and not ${underDay} as used_up,
      ((${today} + 1)::timestamp at time zone 'America/Los_Angeles') as reopens_at,
      ceil(extract(epoch from usage.last_visitor_search_at + ${gap} - now()))::int as wait_seconds
    from ${plotSearchUsage} as usage`);
  const [row] = (
    state as unknown as { rows: { used_up: boolean; reopens_at: string | Date; wait_seconds: number | null }[] }
  ).rows;
  return row.used_up
    ? { reason: "day-used-up", reopensAt: new Date(row.reopens_at).toISOString() }
    : { reason: "too-soon", waitSeconds: Math.max(1, row.wait_seconds ?? 1) };
}
