// One Plot search, for everyone (plot-search spec §6, §7). A POST, so the description never appears in
// an address or an access log. Nothing here may log or store it, or say what a search found.
import { getSessionCookie } from "better-auth/cookies";
import { revalidateTag } from "next/cache";

import { db } from "@/db";
import { auth } from "@/lib/auth";
import { filmTag } from "@/lib/cache-tags";
import { fetchDismissedIds } from "@/lib/dismissals";
import { isOwnerSession } from "@/lib/owner-gate";
import { PlotApiError, requestCandidates } from "@/lib/plot-api";
import { countSearch, PLOT_LIMITS } from "@/lib/plot-limits";
import { findMatches } from "@/lib/plot-matches";
import { DESCRIPTION_MAX, DESCRIPTION_MIN, parsePlotSearch, type PlotSearchOutcome } from "@/lib/plot-search";
import { findFilmRow } from "@/lib/tmdb";

/** Seconds: the API's 30 s timeout, plus TMDB and the database. */
export const maxDuration = 90;

function answer(outcome: PlotSearchOutcome, status = 200): Response {
  return Response.json(outcome, { status, headers: { "cache-control": "no-store" } });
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
    return answer({ ok: false, reason: "invalid", message }, 400);
  }

  let waitSeconds: number | null = null;
  try {
    const ownerId = process.env.OWNER_GITHUB_ID;
    if (!ownerId) throw new Error("OWNER_GITHUB_ID is not set.");
    const owner = await isOwner(request);
    const refusal = await countSearch(db(), owner);
    if (refusal) return answer({ ok: false, ...refusal }, 429);
    if (!owner) waitSeconds = PLOT_LIMITS.visitorGap;

    // Left out before the 15 are chosen, so the Owner still gets 15. Nobody else's list changes.
    const dismissed = owner ? await fetchDismissedIds(db(), ownerId) : [];
    const candidates = await requestCandidates(input, dismissed);
    const { matches, fetched, failed } = await findMatches(db(), ownerId, candidates, findFilmRow);
    for (const id of fetched) revalidateTag(filmTag(id), { expire: 0 }); // may be cached as not found
    if (failed > 0) console.error(`Plot search: TMDB didn't answer for ${failed} films.`);
    if (matches.length === 0 && failed > 0) {
      return answer({ ok: false, reason: "failed", message: "TMDB didn't answer", waitSeconds }, 503);
    }
    return answer({ ok: true, matches, incomplete: failed > 0, waitSeconds });
  } catch (error) {
    if (!(error instanceof PlotApiError)) logFailure(error);
    const message = error instanceof PlotApiError ? error.message : "something went wrong";
    return answer({ ok: false, reason: "failed", message, waitSeconds }, 503);
  }
}
