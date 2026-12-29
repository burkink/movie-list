import "server-only";

// The monthly update of the Plot index (plot-search spec §5.4): start the build on GitHub, and notice
// when it hasn't brought a new index for a while.
import { desc } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { plotExamples } from "@/db/schema";
import { fetchPlotIndexVersion } from "@/lib/plot-api";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- works with any Postgres driver
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

const WORKFLOW = "https://api.github.com/repos/burkink/movie-list/actions/workflows/build-plot-index.yml";
const GITHUB_TIMEOUT_MS = 20_000;

/** A build comes every month and takes 2 to 3 hours, so by now one has failed or never started. */
export const MAX_INDEX_AGE_MS = 42 * 24 * 60 * 60 * 1000;

/** Start **Build plot index** on GitHub. Returns null when it has started, or why it hasn't. */
export async function startPlotIndexBuild(): Promise<string | null> {
  const token = process.env.GITHUB_WORKFLOW_TOKEN;
  if (!token) return "GITHUB_WORKFLOW_TOKEN is not set";
  try {
    const res = await fetch(`${WORKFLOW}/dispatches`, {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "user-agent": "movie-list",
        "x-github-api-version": "2026-03-10",
      },
      body: JSON.stringify({ ref: "main" }),
      cache: "no-store",
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    if (res.ok) return null;
    return res.status === 401 ? "GitHub answered 401: the token has expired or is wrong" : `GitHub answered ${res.status}`;
  } catch (error) {
    return `GitHub didn't answer (${error instanceof Error ? error.name : "unknown error"})`;
  }
}

/** When an index was built, in UTC. Its version starts with that: "2026-12-29-0813-bge-small-en-v1.5". */
export function indexBuiltAt(version: string): Date | null {
  const parts = /^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})-/.exec(version);
  if (!parts) return null;
  const built = new Date(`${parts[1]}T${parts[2]}:${parts[3]}:00Z`);
  return Number.isNaN(built.getTime()) ? null : built;
}

/**
 * When the live index was built, if that is over 6 weeks ago; otherwise null. The examples were last
 * prepared from the index that was live then, so usually the database is enough. Only when that one is
 * old does this ask the API, which may have to wake up.
 */
export async function fetchOutdatedIndex(database: AnyPgDatabase, now = Date.now()): Promise<string | null> {
  const isOutdated = (built: Date | null) => built !== null && now - built.getTime() > MAX_INDEX_AGE_MS;
  const [latest] = await database
    .select({ version: plotExamples.plotIndexVersion })
    .from(plotExamples)
    .orderBy(desc(plotExamples.preparedAt))
    .limit(1);
  const known = latest ? indexBuiltAt(latest.version) : null;
  if (known && !isOutdated(known)) return null;
  const live = indexBuiltAt(await fetchPlotIndexVersion());
  return live && isOutdated(live) ? live.toISOString() : null;
}
