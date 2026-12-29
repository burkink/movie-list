import "server-only";

import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { plotExamples } from "@/db/schema";
import { fetchPlotIndexVersion, requestCandidates } from "@/lib/plot-api";
import { type GeminiPick, pickFilms } from "@/lib/plot-gemini";
import { countSearch } from "@/lib/plot-limits";
import { fetchCards, findMatches } from "@/lib/plot-matches";
import { MATCHES, PLOT_EXAMPLES, type PlotMatch } from "@/lib/plot-search";
import type { FetchFilm } from "@/lib/row-refresh";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

/** The examples that can be opened, in the order of the list. */
export async function fetchReadyExamples(database: AnyPgDatabase): Promise<string[]> {
  const rows = await database.select({ description: plotExamples.description }).from(plotExamples);
  const ready = new Set(rows.map((row) => row.description));
  return PLOT_EXAMPLES.filter((description) => ready.has(description));
}

/**
 * The stored results of an example, or null if there are none. `explained` gives Gemini's picks with
 * their reasons; otherwise it's the API's first 15 with passages, as in a search without Gemini.
 */
export async function fetchExample(
  database: AnyPgDatabase,
  ownerId: string,
  description: string,
  explained: boolean,
): Promise<PlotMatch[] | null> {
  if (!PLOT_EXAMPLES.includes(description)) return null;
  const [example] = await database.select().from(plotExamples).where(eq(plotExamples.description, description));
  if (!example) return null;

  const candidates = new Map(example.candidates.map((candidate) => [candidate.tmdbId, candidate]));
  const chosen = explained
    ? example.picks.map(({ tmdbId, reason }) => ({ ...candidates.get(tmdbId)!, reason }))
    : example.candidates.slice(0, MATCHES).map((candidate) => ({ ...candidate, reason: null }));
  const cards = await fetchCards(
    database,
    ownerId,
    chosen.map((film) => film.tmdbId),
  );
  return chosen.flatMap((film) => {
    const card = cards.get(film.tmdbId);
    return card ? [{ ...card, ...film }] : [];
  });
}

export type ExamplesReport = {
  plotIndexVersion: string;
  prepared: string[];
  /** These keep their old results, if they have any, and the next run tries them again. */
  failed: string[];
  /** Films whose details were fetched from TMDB. */
  fetched: number[];
};

/**
 * Prepare the examples that have no results from the live Plot index. Each is one Gemini call and
 * counts as one of the Owner's searches, so the day's total stays within the limit. An example is
 * replaced only when all of its results are there. Throws if the API can't say which index it has.
 */
export async function prepareExamples(
  database: AnyPgDatabase,
  ownerId: string,
  fetchFilm: FetchFilm,
): Promise<ExamplesReport> {
  const plotIndexVersion = await fetchPlotIndexVersion();
  const rows = await database
    .select({ description: plotExamples.description })
    .from(plotExamples)
    .where(eq(plotExamples.plotIndexVersion, plotIndexVersion));
  const current = new Set(rows.map((row) => row.description));

  const report: ExamplesReport = { plotIndexVersion, prepared: [], failed: [], fetched: [] };
  for (const description of PLOT_EXAMPLES) {
    if (current.has(description)) continue;
    const input = { description, decade: null, genre: null, language: null, hiddenGems: false };
    const candidates = await requestCandidates(input).catch(() => []); // it has logged why
    const { matches, fetched, failed } = await findMatches(database, ownerId, candidates, candidates.length, fetchFilm);
    report.fetched.push(...fetched);

    const count = Math.min(MATCHES, matches.length);
    const picks: GeminiPick[] = [];
    // Counted last, so a day with TMDB down uses up no searches.
    if (count > 0 && failed === 0 && (await countSearch(database, true)) === null) {
      const byId = new Map(candidates.map((candidate) => [candidate.tmdbId, candidate]));
      const films = matches.map((match) => byId.get(match.tmdbId)!);
      for await (const pick of pickFilms(description, films, count, new AbortController().signal)) picks.push(pick);
    }
    if (count === 0 || picks.length < count) {
      report.failed.push(description);
      continue;
    }

    const results = {
      plotIndexVersion,
      candidates: matches.map(({ tmdbId, passage, articleUrl }) => ({ tmdbId, passage, articleUrl })),
      picks: picks.map(({ index, reason }) => ({ tmdbId: matches[index].tmdbId, reason })),
    };
    await database
      .insert(plotExamples)
      .values({ description, ...results })
      .onConflictDoUpdate({ target: plotExamples.description, set: { ...results, preparedAt: sql`now()` } });
    report.prepared.push(description);
  }
  return report;
}
