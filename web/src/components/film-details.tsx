import { Suspense } from "react";

import { Poster } from "@/components/film-card";
import { OwnerComment } from "@/components/owner-comment";
import { Trailer } from "@/components/trailer";
import { formatRuntime, formatScore, formatWatchDate } from "@/lib/film-format";
import type { FilmDetails as Film } from "@/lib/film-query";

function Credits({ label, names }: { label: string; names: string[] }) {
  if (names.length === 0) return null;
  return (
    <div>
      <dt className="font-mono text-xs tracking-widest text-muted uppercase">{label}</dt>
      <dd className="mt-1 text-foreground">{names.join(", ")}</dd>
    </div>
  );
}

/** A Film's details, shared by the full page and the modal. `headingId` labels the modal. */
export function FilmDetails({ film, headingId, as: Heading = "h1" }: { film: Film; headingId?: string; as?: "h1" | "h2" }) {
  const runtime = formatRuntime(film.runtime);
  const score = formatScore(film.voteAverage);
  const watchedOn = formatWatchDate(film.watched?.watchedOn ?? null);
  const meta = [film.year, runtime, score ? `★ ${score} on TMDB` : null].filter(Boolean);

  return (
    <article className="grid gap-8 md:grid-cols-[16rem_1fr] md:gap-10">
      <div className="mx-auto w-48 md:mx-0 md:w-full">
        <Poster title={film.title} year={film.year} posterPath={film.posterPath} />
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        <header>
          <Heading id={headingId} className="font-serif text-4xl leading-tight text-foreground sm:text-5xl">
            {film.title}
          </Heading>
          {film.originalTitle ? <p className="mt-1 text-muted italic">{film.originalTitle}</p> : null}
          {meta.length ? <p className="mt-3 text-muted">{meta.join(" · ")}</p> : null}
          {film.genres.length ? (
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Genres">
              {film.genres.map((g) => (
                <li key={g} className="rounded-full border border-rule px-3 py-1 text-sm text-muted">
                  {g}
                </li>
              ))}
            </ul>
          ) : null}
        </header>

        {film.watched ? (
          <p className="text-foreground">
            Watched{watchedOn ? ` on ${watchedOn}` : ""}
            <span className="text-muted"> · </span>
            {film.watched.liked ? (
              <span>
                <span role="img" aria-label="Liked">
                  👍
                </span>{" "}
                Liked it
              </span>
            ) : (
              <span className="text-muted">Not a favourite</span>
            )}
          </p>
        ) : null}

        <Suspense fallback={null}>
          <OwnerComment tmdbId={film.tmdbId} />
        </Suspense>

        {film.overview ? <p className="max-w-prose leading-relaxed text-foreground">{film.overview}</p> : null}

        <dl className="grid gap-4 sm:grid-cols-2">
          <Credits label={film.directors.length > 1 ? "Directors" : "Director"} names={film.directors} />
          <Credits label="Cast" names={film.topCast} />
        </dl>

        {film.trailerKey ? <Trailer youtubeKey={film.trailerKey} title={film.title} /> : null}
      </div>
    </article>
  );
}
