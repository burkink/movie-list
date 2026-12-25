import "server-only";

import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

import { db } from "@/db";
import { auth } from "@/lib/auth";
import { describeFilm } from "@/lib/film-format";
import { fetchFilm, fetchOwnerComment, type FilmDetails } from "@/lib/film-query";
import { isOwnerSession } from "@/lib/owner-gate";
import { filmTag, WATCHED_TAG } from "@/lib/cache-tags";

function ownerId(): string {
  const id = process.env.OWNER_GITHUB_ID;
  if (!id) throw new Error("OWNER_GITHUB_ID is not set.");
  return id;
}

/** Public details of a Film, cached. Null when the Film is not in the database. */
export async function getFilm(tmdbId: number): Promise<FilmDetails | null> {
  "use cache";
  cacheTag(WATCHED_TAG, filmTag(tmdbId));
  cacheLife("days");

  return fetchFilm(db(), ownerId(), tmdbId);
}

/**
 * The Owner's comment, read per request and never cached. A Visitor without a session cookie
 * returns early without touching the database; any other session must be the Owner's.
 */
export async function getCommentForOwner(tmdbId: number): Promise<string | null> {
  const requestHeaders = await headers();
  if (!getSessionCookie(requestHeaders)) return null;
  // Only for a real request: Next also prerenders this route ahead of time, cuts the session query
  // off halfway, and the logged error would include the session token.
  await connection();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!isOwnerSession(session, process.env.OWNER_GITHUB_ID)) return null;
  return fetchOwnerComment(db(), ownerId(), tmdbId);
}

/** Title, description and poster for a Film's page, shared with the modal route. */
export function filmMetadata(film: FilmDetails | null): Metadata {
  if (!film) return { title: "Not found · Movie List" };
  const title = `${film.title}${film.year ? ` (${film.year})` : ""} · Movie List`;
  const description = describeFilm(film.title, film.year, film.overview);
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "video.movie",
      images: film.posterPath ? [{ url: `https://image.tmdb.org/t/p/w500${film.posterPath}`, width: 500, height: 750 }] : undefined,
    },
  };
}
