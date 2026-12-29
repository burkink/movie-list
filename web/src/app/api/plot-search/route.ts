// One Plot search, for everyone (plot-search spec §6, §7). A POST, so the description never appears in
// an address or an access log. Nothing here may log or store it, or say what a search found.
// The answer is one line of JSON for each film, sent as soon as the film is ready.
import { getSessionCookie } from "better-auth/cookies";
import { revalidateTag } from "next/cache";

import { db } from "@/db";
import { auth } from "@/lib/auth";
import { filmTag } from "@/lib/cache-tags";
import { fetchDismissedIds } from "@/lib/dismissals";
import { isOwnerSession } from "@/lib/owner-gate";
import { PlotApiError, requestCandidates } from "@/lib/plot-api";
import { pickFilms, usesGemini } from "@/lib/plot-gemini";
import { countSearch, PLOT_LIMITS } from "@/lib/plot-limits";
import { findMatches } from "@/lib/plot-matches";
import {
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  MATCHES,
  parsePlotSearch,
  type PlotSearchEvent,
  type PlotSearchProblem,
} from "@/lib/plot-search";
import { findFilmRow } from "@/lib/tmdb";

/** Seconds: 30 for the API and 25 for Gemini, plus TMDB and the database. */
export const maxDuration = 120;

function refuse(problem: PlotSearchProblem, status: number): Response {
  return Response.json(problem, { status, headers: { "cache-control": "no-store" } });
}

/** Sends each event as a line. `stop` is called when the person leaves before the last one. */
function stream(events: AsyncGenerator<PlotSearchEvent>, stop: () => void): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
    },
    cancel: stop,
  });
  return new Response(body, {
    // "no-transform": compressing the lines could hold them back.
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform" },
  });
}

/** Visitors have no session cookie, so they never cost a session query. */
async function isOwner(request: Request): Promise<boolean> {
  if (!getSessionCookie(request)) return false;
  const session = await auth.api.getSession({ headers: request.headers });
  return isOwnerSession(session, process.env.OWNER_GITHUB_ID);
}

/** The kind of error only: a database error's message lists the films it was asked for. */
function logFailure(error: unknown) {
  const { name, cause } = error instanceof Error ? error : new Error("not an error");
  console.error(`Plot search failed: ${name}${cause instanceof Error ? `, ${cause.name}` : ""}`);
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return new Response(null, { status: 403 });

  const input = parsePlotSearch(await request.json().catch(() => null));
  if (!input) {
    const message = `Describe the film in ${DESCRIPTION_MIN} to ${DESCRIPTION_MAX} characters.`;
    return refuse({ reason: "invalid", message }, 400);
  }

  let waitSeconds: number | null = null;
  try {
    const ownerId = process.env.OWNER_GITHUB_ID;
    if (!ownerId) throw new Error("OWNER_GITHUB_ID is not set.");
    const owner = await isOwner(request);
    const refusal = await countSearch(db(), owner);
    if (refusal) return refuse(refusal, 429);
    if (!owner) waitSeconds = PLOT_LIMITS.visitorGap;

    // Left out before the 15 are chosen, so the Owner still gets 15. Nobody else's list changes.
    const dismissed = owner ? await fetchDismissedIds(db(), ownerId) : [];
    const candidates = await requestCandidates(input, dismissed);
    const gemini = usesGemini(request.headers);
    // Gemini may pick any of the candidates, so each needs its details first.
    const wanted = gemini ? candidates.length : MATCHES;
    const { matches, fetched, failed } = await findMatches(db(), ownerId, candidates, wanted, findFilmRow);
    for (const id of fetched) revalidateTag(filmTag(id), { expire: 0 }); // may be cached as not found
    if (failed > 0) console.error(`Plot search: TMDB didn't answer for ${failed} films.`);
    if (matches.length === 0 && failed > 0) {
      return refuse({ reason: "failed", message: "TMDB didn't answer", waitSeconds }, 503);
    }

    const byId = new Map(candidates.map((candidate) => [candidate.tmdbId, candidate]));
    const stopped = new AbortController();
    async function* events(): AsyncGenerator<PlotSearchEvent> {
      const expected = Math.min(MATCHES, matches.length);
      yield { type: "start", expected, waitSeconds };
      const left = new Set(matches);
      if (gemini && expected > 0) {
        const films = matches.map((match) => byId.get(match.tmdbId)!);
        for await (const { index, reason } of pickFilms(input!.description, films, expected, stopped.signal)) {
          left.delete(matches[index]);
          yield { type: "match", match: { ...matches[index], reason } };
        }
      }
      // Whatever Gemini didn't pick goes to the next best candidates, with a passage instead of a reason.
      const missing = expected - (matches.length - left.size);
      for (const match of [...left].slice(0, missing)) yield { type: "match", match };
      yield { type: "done", incomplete: failed > 0 };
    }
    return stream(events(), () => stopped.abort());
  } catch (error) {
    if (!(error instanceof PlotApiError)) logFailure(error);
    const message = error instanceof PlotApiError ? error.message : "something went wrong";
    return refuse({ reason: "failed", message, waitSeconds }, 503);
  }
}
