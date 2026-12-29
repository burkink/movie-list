// The stored results of one example search. It asks neither the API nor Gemini and doesn't count
// towards the limits. Examples are public, so unlike a search they can be in the address.
import { db } from "@/db";
import { fetchDismissedIds } from "@/lib/dismissals";
import { fetchExample } from "@/lib/plot-examples";
import { usesGemini } from "@/lib/plot-gemini";
import type { PlotMatch } from "@/lib/plot-search";
import { isOwnerRequest } from "@/lib/require-owner";

const answer = (matches: PlotMatch[] | null, status = 200) =>
  Response.json(matches, { status, headers: { "cache-control": "no-store" } }); // depends on the person and country

export async function GET(request: Request) {
  const description = new URL(request.url).searchParams.get("search") ?? "";
  try {
    const ownerId = process.env.OWNER_GITHUB_ID;
    if (!ownerId) throw new Error("OWNER_GITHUB_ID is not set.");
    const matches = await fetchExample(db(), ownerId, description, usesGemini(request.headers));
    if (!matches) return answer(null, 404);
    const dismissed = new Set((await isOwnerRequest(request)) ? await fetchDismissedIds(db(), ownerId) : []);
    return answer(matches.filter((film) => !dismissed.has(film.tmdbId)));
  } catch (error) {
    console.error("Plot example failed:", error instanceof Error ? error.name : "unknown error");
    return answer(null, 503);
  }
}
