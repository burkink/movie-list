import "server-only";

import type { PlotSearchInput } from "@/lib/plot-search";

/** The API takes about 7 seconds to wake up and well under one to search. */
export const PLOT_API_TIMEOUT_MS = 30_000;

/** One of the API's 30 candidates, best first. Its title, year and plot are Wikipedia's and Wikidata's, not TMDB's. */
export type Candidate = {
  tmdbId: number;
  title: string;
  year: number | null;
  plot: string;
  passage: string;
  articleUrl: string;
};

/** Its message is for the page, after "Couldn't search: ". */
export class PlotApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlotApiError";
  }
}

type Body = {
  candidates: { tmdb_id: number; title: string; year: number | null; plot: string; passage: string; article_url: string }[];
};

function isBody(value: unknown): value is Body {
  const body = value as Partial<Body> | null;
  return (
    Array.isArray(body?.candidates) &&
    body.candidates.every(
      (c) =>
        Number.isInteger(c?.tmdb_id) &&
        c.tmdb_id > 0 &&
        typeof c.title === "string" &&
        (c.year === null || Number.isInteger(c.year)) &&
        typeof c.plot === "string" &&
        typeof c.passage === "string" &&
        typeof c.article_url === "string" &&
        c.article_url.startsWith("https://en.wikipedia.org/"),
    )
  );
}

/**
 * Ask the Cloud Run API for the Films whose plots fit best. The log gets the kind of failure only,
 * never the description or the answer: the page promises that searches aren't stored.
 */
export async function requestCandidates(
  input: PlotSearchInput,
  excludeTmdbIds: readonly number[] = [],
): Promise<Candidate[]> {
  const base = process.env.REC_API_URL;
  const secret = process.env.REC_API_SECRET;
  if (!base || !secret) {
    console.error("Plot search: REC_API_URL or REC_API_SECRET is not set.");
    throw new PlotApiError("the search service isn't set up yet");
  }

  let status: number;
  let answer: unknown;
  try {
    const res = await fetch(new URL("/v1/plot-search", base), {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({
        description: input.description,
        decade: input.decade,
        genre: input.genre,
        language: input.language,
        hidden_gems: input.hiddenGems,
        exclude_tmdb_ids: excludeTmdbIds,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(PLOT_API_TIMEOUT_MS), // covers reading the body too
    });
    status = res.status;
    answer = res.ok ? await res.json() : null;
  } catch (error) {
    const name = error instanceof Error ? error.name : "unknown error";
    console.error(`Plot search: the API didn't answer (${name}).`);
    throw new PlotApiError(`the search service ${name === "TimeoutError" ? "took too long" : "didn't answer"}`);
  }

  if (status !== 200 || !isBody(answer)) {
    console.error(`Plot search: the API answered ${status}${status === 200 ? " in an unexpected shape" : ""}.`);
    throw new PlotApiError(status === 503 ? "the search service isn't ready yet" : "the search service failed");
  }
  return answer.candidates.map(({ tmdb_id: tmdbId, title, year, plot, passage, article_url: articleUrl }) => ({
    tmdbId,
    title,
    year,
    plot,
    passage,
    articleUrl,
  }));
}

/** Which Plot index the API answers from. This also wakes the API up. */
export async function fetchPlotIndexVersion(): Promise<string> {
  const base = process.env.REC_API_URL;
  if (!base) throw new PlotApiError("the search service isn't set up yet");
  const res = await fetch(new URL("/health", base), {
    cache: "no-store",
    signal: AbortSignal.timeout(PLOT_API_TIMEOUT_MS),
  });
  const version = res.ok ? ((await res.json()) as { plot_index_version?: unknown }).plot_index_version : null;
  if (typeof version !== "string" || !version) throw new PlotApiError("the search service has no Plot index");
  return version;
}
