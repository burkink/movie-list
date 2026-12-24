"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { getOverdueFilms } from "@/app/actions/watched";
import { useOwnerTools } from "@/components/owner-tools";

/**
 * For the Owner only, and only when something is wrong: Films whose TMDB details the daily job
 * should have refreshed by now. Vercel keeps its logs for an hour, so this is where it shows.
 */
export function OverdueFilmsNote() {
  const { isOwner } = useOwnerTools();
  const [films, setFilms] = useState<{ tmdbId: number; title: string }[]>([]);

  useEffect(() => {
    if (!isOwner) return;
    let live = true;
    getOverdueFilms().then((res) => {
      if (live && res.ok) setFilms(res.value);
    });
    return () => {
      live = false;
    };
  }, [isOwner]);

  if (!isOwner || films.length === 0) return null;
  const listed = films.slice(0, 5);
  return (
    <aside aria-label="Out-of-date film details" className="mb-10 rounded-lg border border-rule bg-surface p-5 text-sm">
      <p className="text-foreground">
        {films.length === 1 ? "1 film has" : `${films.length} films have`} details from TMDB that are over 5 months old.
      </p>
      <p className="mt-1">
        {films.length > listed.length
          ? "The daily update probably isn't running. Check Cron Jobs in the Vercel project's settings. The oldest: "
          : "TMDB may have removed them, or the daily update isn't running: "}
        {listed.map((film, i) => (
          <span key={film.tmdbId}>
            {i > 0 ? ", " : ""}
            <Link href={`/film/${film.tmdbId}`} scroll={false} className="underline underline-offset-4">
              {film.title}
            </Link>
          </span>
        ))}
        . TMDB&rsquo;s terms allow 6 months.
      </p>
    </aside>
  );
}
