import Image from "next/image";

import type { WatchedCard } from "@/lib/watched-query";

const POSTER_BASE = "https://image.tmdb.org/t/p/w342";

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

export function FilmCard({ film }: { film: WatchedCard }) {
  return (
    <figure className="min-w-0">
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
  );
}
