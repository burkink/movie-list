import "server-only";

import type { RecRequest, RecResponse } from "@/lib/for-you-refresh";
import { RefreshError } from "@/lib/row-refresh";

/** Long enough for a cold start, and well under Vercel's function limit (spec §7). */
export const REC_API_TIMEOUT_MS = 60_000;

type Body = { model_version: string; items: { tmdb_id: number; score: number }[] };

function isBody(value: unknown): value is Body {
  const body = value as Partial<Body> | null;
  return (
    typeof body?.model_version === "string" &&
    Array.isArray(body.items) &&
    body.items.every((i) => Number.isInteger(i?.tmdb_id) && i.tmdb_id > 0 && Number.isFinite(i.score))
  );
}

function reasonFor(status: number): string {
  if (status === 401) return "the recommendation service refused this site's secret";
  if (status === 422) return "the recommendation service couldn't use your Watched films";
  return "the recommendation service failed";
}

/**
 * Ask the Cloud Run API for a For-you row. Every failure is a RefreshError the Owner can read; the
 * details go to the server log, never the secret.
 */
export async function requestRecommendations(request: RecRequest): Promise<RecResponse> {
  const base = process.env.REC_API_URL;
  const secret = process.env.REC_API_SECRET;
  if (!base || !secret) {
    console.error("For you: REC_API_URL or REC_API_SECRET is not set.");
    throw new RefreshError("the recommendation service isn't set up yet");
  }

  let status: number;
  let answer: unknown;
  try {
    const res = await fetch(new URL("/v1/recommendations", base), {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify(request),
      cache: "no-store",
      signal: AbortSignal.timeout(REC_API_TIMEOUT_MS), // covers reading the body too
    });
    status = res.status;
    answer = res.ok ? await res.json() : await res.text();
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    console.error("For you: the recommendations API didn't answer.", error);
    throw new RefreshError(`the recommendation service ${timedOut ? "took too long" : "didn't answer"}`);
  }

  if (status !== 200) {
    console.error(`For you: the recommendations API answered ${status}: ${String(answer).slice(0, 500)}`);
    throw new RefreshError(reasonFor(status));
  }
  if (!isBody(answer)) {
    console.error("For you: the recommendations API's answer has an unexpected shape.");
    throw new RefreshError(reasonFor(500));
  }
  return {
    modelVersion: answer.model_version,
    items: answer.items.map((i) => ({ tmdbId: i.tmdb_id, score: i.score })),
  };
}
