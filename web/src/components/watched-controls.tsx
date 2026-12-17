import Link from "next/link";
import type { ReactNode } from "react";

import { SORT_LABELS, WATCHED_SORTS, watchedHref, type WatchedQuery } from "@/lib/watched-params";
import type { WatchedFacets } from "@/lib/watched-query";

/**
 * A link chip. `pin` moves it to the front of its row on phones while active, so a selected
 * decade or genre is not hidden off the edge of a sideways-scrolling row.
 */
function Chip({ href, active, pin, children }: { href: string; active: boolean; pin?: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={`shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap transition-colors ${active && pin ? "max-sm:-order-1 " : ""}${
        active
          ? "border-foreground bg-foreground text-background"
          : "border-rule text-muted hover:border-foreground hover:text-foreground"
      }`}
    >
      {children}
    </Link>
  );
}

/** One labelled row of chips. Scrolls sideways on phones, wraps on wider screens. */
function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:gap-4">
      <p className="w-16 shrink-0 font-mono text-xs tracking-widest text-muted uppercase">{label}</p>
      <div
        role="group"
        aria-label={label}
        className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
      >
        {children}
      </div>
    </div>
  );
}

/** Sort and filter chips for /watched. Each chip is a link to the view it selects. */
export function WatchedControls({ query, facets }: { query: WatchedQuery; facets: WatchedFacets }) {
  const genres = query.genre && !facets.genres.includes(query.genre) ? [...facets.genres, query.genre] : facets.genres;
  const decades =
    query.decade !== null && !facets.decades.includes(query.decade) ? [...facets.decades, query.decade] : facets.decades;

  return (
    <nav aria-label="Sort and filter" className="flex flex-col gap-4">
      <ChipRow label="Sort">
        {WATCHED_SORTS.map((sort) => (
          <Chip key={sort} href={watchedHref({ ...query, sort })} active={query.sort === sort}>
            {SORT_LABELS[sort]}
          </Chip>
        ))}
        <Chip href={watchedHref({ ...query, liked: !query.liked })} active={query.liked} pin>
          👍 Liked only
        </Chip>
      </ChipRow>
      <ChipRow label="Decade">
        <Chip href={watchedHref({ ...query, decade: null })} active={query.decade === null}>
          All
        </Chip>
        {decades.map((decade) => (
          <Chip key={decade} href={watchedHref({ ...query, decade })} active={query.decade === decade} pin>
            {decade}s
          </Chip>
        ))}
      </ChipRow>
      <ChipRow label="Genre">
        <Chip href={watchedHref({ ...query, genre: null })} active={query.genre === null}>
          All
        </Chip>
        {genres.map((genre) => (
          <Chip key={genre} href={watchedHref({ ...query, genre })} active={query.genre === genre} pin>
            {genre}
          </Chip>
        ))}
      </ChipRow>
    </nav>
  );
}
