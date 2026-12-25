"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getWatchlist, unsaveFilm } from "@/app/actions/watched";
import { Poster, WATCHED_GRID_CLASS } from "@/components/film-card";
import { useOwnerTools, useWatchedChanges } from "@/components/owner-tools";
import { Section } from "@/components/section";
import type { WatchlistCard } from "@/lib/watched-mutations";

type Load = { state: "loading" } | { state: "error"; error: string } | { state: "ready"; films: WatchlistCard[] };

function toLoad(res: Awaited<ReturnType<typeof getWatchlist>>): Load {
  return res.ok ? { state: "ready", films: res.value } : { state: "error", error: res.error };
}

/**
 * The Owner's Watchlist, between 01 Recommendations and 02 Watched. It renders nothing for
 * Visitors and loads through a server action, so the page's cached HTML never contains it.
 */
export function WatchlistSection() {
  const { isOwner } = useOwnerTools();
  if (!isOwner) return null;
  return <Watchlist />;
}

function Watchlist() {
  const { openMarkWatched, notify } = useOwnerTools();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [removing, setRemoving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchList = useCallback(async () => {
    const res = await getWatchlist();
    setLoad(toLoad(res));
  }, []);

  useEffect(() => {
    let live = true;
    getWatchlist().then((res) => live && setLoad(toLoad(res)));
    return () => {
      live = false;
    };
  }, []);

  // Saves and removals in the search palette, and Mark watched, show here at once.
  useWatchedChanges((change) => {
    setLoad((prev) => {
      if (prev.state !== "ready") return prev;
      if (change.type === "saved") {
        if (prev.films.some((f) => f.tmdbId === change.film.tmdbId)) return prev;
        return { state: "ready", films: [change.film, ...prev.films] };
      }
      if (change.type === "unsaved" || change.type === "added") {
        return { state: "ready", films: prev.films.filter((f) => f.tmdbId !== change.tmdbId) };
      }
      return prev;
    });
  });

  async function remove(film: WatchlistCard) {
    setError(null);
    setRemoving(film.tmdbId);
    const res = await unsaveFilm(film.tmdbId);
    setRemoving(null);
    if (res.ok) {
      notify({ type: "unsaved", tmdbId: film.tmdbId }, `Removed ${film.title} from the Watchlist.`);
    } else {
      setError(res.error);
      fetchList(); // show the list as it really is
    }
  }

  const count = load.state === "ready" ? load.films.length : null;

  return (
    <Section id="watchlist" title={<>Watchlist</>}>
      {load.state === "loading" ? <p>Loading your Watchlist…</p> : null}
      {load.state === "error" ? (
        <p>
          {load.error}{" "}
          <button type="button" onClick={fetchList} className="underline underline-offset-4 hover:text-foreground">
            Try again
          </button>
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mb-6 text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
      {count === 0 ? (
        <p className="max-w-xl">
          Nothing saved yet. Search with ⌘K and choose <span className="text-foreground">Save</span> on a film you
          want to watch. Only you can see this list.
        </p>
      ) : null}
      {load.state === "ready" && load.films.length > 0 ? (
        <>
          <p className="mb-10">
            <span className="font-serif text-3xl text-foreground">{count}</span> {count === 1 ? "film" : "films"} to
            watch next. Only you can see this list.
          </p>
          <ul className={WATCHED_GRID_CLASS}>
            {load.films.map((film) => (
              <li key={film.tmdbId} className="min-w-0">
                <Link
                  href={`/film/${film.tmdbId}`}
                  scroll={false}
                  className="group block min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
                >
                  <figure className="min-w-0 transition-opacity group-hover:opacity-85">
                    <Poster title={film.title} year={film.year} posterPath={film.posterPath} />
                    <figcaption className="mt-2 text-sm leading-snug">
                      <span className="line-clamp-2 text-foreground">{film.title}</span>
                      <span className="text-muted">{film.year ?? "—"}</span>
                    </figcaption>
                  </figure>
                </Link>
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
                  <button
                    type="button"
                    onClick={() => openMarkWatched(film)}
                    aria-label={`Mark ${film.title} watched`}
                    className="min-h-6 text-foreground underline-offset-4 hover:underline"
                  >
                    Mark watched
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(film)}
                    disabled={removing !== null}
                    aria-label={`Remove ${film.title} from the Watchlist`}
                    className="min-h-6 text-muted underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
                  >
                    {removing === film.tmdbId ? "Removing…" : "Remove"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Section>
  );
}
