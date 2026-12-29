// Turns the API's candidates into the Films on the page (plot-search spec §6, step 4). The database
// and TMDB come in as arguments, so tests run without the network.
import { and, eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { films, userFilms } from "@/db/schema";
import type { Candidate } from "@/lib/plot-api";
import type { PlotMatch } from "@/lib/plot-search";
import { filmsNeedingDetails } from "@/lib/recs-mutations";
import { type FetchFilm, settleAll } from "@/lib/row-refresh";
import { upsertFilm } from "@/lib/watched-mutations";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

/** TMDB requests at a time. A search needs up to 30 at once, and TMDB allows about 40 a second. */
const TMDB_CONCURRENCY = 8;

/**
 * The best `count` candidates that have a film page, in the API's order. Films without stored details
 * get them from TMDB first. The next candidate takes the place of one that TMDB no longer has or
 * can't answer for; `failed` counts the latter.
 */
export async function findMatches(
  database: AnyPgDatabase,
  ownerId: string,
  candidates: readonly Candidate[],
  count: number,
  fetchFilm: FetchFilm,
): Promise<{ matches: PlotMatch[]; fetched: number[]; failed: number }> {
  const matches: PlotMatch[] = [];
  const fetched: number[] = [];
  let failed = 0;

  for (let next = 0; matches.length < count && next < candidates.length; ) {
    const batch = candidates.slice(next, next + count - matches.length);
    next += batch.length;

    const needed = await filmsNeedingDetails(
      database,
      batch.map((c) => c.tmdbId),
    );
    const gone = new Set<number>();
    const unanswered = new Set<number>();
    const answers = await settleAll(needed, TMDB_CONCURRENCY, async (tmdbId) => {
      const row = await fetchFilm(tmdbId);
      if (row) await upsertFilm(database, row);
      return row !== null;
    });
    for (const [i, answer] of answers.entries()) {
      if (answer.status === "rejected") unanswered.add(needed[i]);
      else if (answer.value) fetched.push(needed[i]);
      else gone.add(needed[i]);
    }

    const rows = await database
      .select({
        tmdbId: films.tmdbId,
        title: films.title,
        year: films.year,
        posterPath: films.posterPath,
        status: userFilms.status,
      })
      .from(films)
      // Only the status "watched" is asked for: the Watchlist is the Owner's alone.
      .leftJoin(
        userFilms,
        and(eq(userFilms.tmdbId, films.tmdbId), eq(userFilms.userId, ownerId), eq(userFilms.status, "watched")),
      )
      .where(
        inArray(
          films.tmdbId,
          batch.map((c) => c.tmdbId),
        ),
      );
    const stored = new Map(rows.map((r) => [r.tmdbId, r]));
    for (const { tmdbId, passage, articleUrl } of batch) {
      const film = stored.get(tmdbId); // details older than 5 months still do when TMDB is down
      if (film && !gone.has(tmdbId)) {
        const { status, ...card } = film;
        matches.push({ ...card, watched: status === "watched", reason: null, passage, articleUrl });
      } else if (unanswered.has(tmdbId)) failed += 1;
    }
  }
  return { matches, fetched, failed };
}
