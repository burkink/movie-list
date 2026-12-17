import Link from "next/link";

import { FilmCard, WATCHED_GRID_CLASS } from "@/components/film-card";
import type { WatchedCard } from "@/lib/watched-query";

/** Cards past two rows are hidden at each grid width: 3, 4, 5, then 6 columns. */
function rowLimitClass(index: number): string {
  if (index >= 10) return "hidden lg:block";
  if (index >= 8) return "hidden md:block";
  if (index >= 6) return "hidden sm:block";
  return "";
}

/** Two rows of the most recent Watched films on `/`, with a link to the full list. */
export function WatchedPreview({ films, total }: { films: WatchedCard[]; total: number }) {
  return (
    <>
      <ul className={WATCHED_GRID_CLASS}>
        {films.map((film, i) => (
          <li key={film.tmdbId} className={rowLimitClass(i)}>
            <FilmCard film={film} />
          </li>
        ))}
      </ul>
      {total > 0 ? (
        <Link
          href="/watched"
          className="mt-10 inline-block rounded-full border border-rule px-4 py-2 text-sm text-foreground transition-colors hover:bg-surface"
        >
          See all {total} films →
        </Link>
      ) : null}
    </>
  );
}
