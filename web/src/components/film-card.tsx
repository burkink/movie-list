import Image from "next/image";
import Link from "next/link";

import { CardEditButton } from "@/components/owner-tools";
import type { WatchedCard } from "@/lib/watched-query";

const POSTER_BASE = "https://image.tmdb.org/t/p/w342";

/** Poster grid columns, shared by the home preview and the full list so rows line up. */
export const WATCHED_GRID_CLASS = "grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6";

/** A 2:3 poster from TMDB's CDN, or a placeholder card of the same shape. */
export function Poster({ title, year, posterPath }: Pick<WatchedCard, "title" | "year" | "posterPath">) {
  if (posterPath) {
    return (
      <Image
        src={`${POSTER_BASE}${posterPath}`}
        alt={`Poster for ${title}`}
        width={342}
        height={513}
        unoptimized
        loading="lazy"
        className="aspect-[2/3] w-full rounded-lg bg-surface object-cover"
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={`${title}, no poster`}
      className="flex aspect-[2/3] w-full flex-col justify-end rounded-lg bg-surface p-3"
    >
      <span className="font-serif text-lg leading-tight text-foreground">{title}</span>
      {year ? <span className="mt-1 text-xs text-muted">{year}</span> : null}
    </div>
  );
}

/** A poster card that opens the Film (as a modal over the page on client navigation). */
export function FilmCard({ film }: { film: WatchedCard }) {
  return (
    <div className="group/card relative min-w-0">
      <Link
        href={`/film/${film.tmdbId}`}
        scroll={false}
        className="group block min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
      >
        <figure className="min-w-0 transition-opacity group-hover:opacity-85">
          <Poster title={film.title} year={film.year} posterPath={film.posterPath} />
          <figcaption className="mt-2 text-sm leading-snug">
            <span className="line-clamp-2 text-foreground">{film.title}</span>
            <span className="text-muted">
              {film.year ?? "—"}
              {film.liked ? (
                <span className="ml-1.5" role="img" aria-label="Liked">
                  👍
                </span>
              ) : null}
            </span>
          </figcaption>
        </figure>
      </Link>
      <CardEditButton film={film} />
    </div>
  );
}
