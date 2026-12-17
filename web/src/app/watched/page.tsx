import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { WatchedControls } from "@/components/watched-controls";
import { WatchedGrid } from "@/components/watched-grid";
import { getWatchedCount, getWatchedFacets, getWatchedPage } from "@/lib/watched";
import {
  DEFAULT_QUERY,
  filtersOf,
  hasFilters,
  parseWatchedQuery,
  watchedHref,
  watchedQueryString,
} from "@/lib/watched-params";

export const metadata: Metadata = {
  title: "Watched · Movie List",
  description: "Every film I have watched, with sort and filters.",
};

export default function WatchedPage({ searchParams }: PageProps<"/watched">) {
  return (
    <>
      <SiteNav />
      <main id="top" className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        <div className="pt-16 pb-10 sm:pt-24">
          <Link href="/#watched" className="text-sm text-muted transition-colors hover:text-foreground">
            ← Back to the main page
          </Link>
          <h1 className="mt-6 font-serif text-5xl leading-tight sm:text-7xl">Watched</h1>
        </div>
        <Suspense fallback={<p className="text-muted">Loading films…</p>}>
          <WatchedResults searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

/** The part of the page that depends on the URL's sort and filters. */
async function WatchedResults({ searchParams }: Pick<PageProps<"/watched">, "searchParams">) {
  const query = parseWatchedQuery(await searchParams);
  const filtered = hasFilters(query);
  const [count, total, facets, firstPage] = await Promise.all([
    getWatchedCount(filtersOf(query)),
    getWatchedCount(),
    getWatchedFacets(),
    getWatchedPage(query, null),
  ]);
  const queryString = watchedQueryString(query);
  const clearHref = watchedHref({ ...DEFAULT_QUERY, sort: query.sort });

  return (
    <>
      <WatchedControls query={query} facets={facets} />
      <p className="mt-10 mb-8 text-muted" aria-live="polite">
        <span className="font-serif text-3xl text-foreground">{count}</span> {count === 1 ? "film" : "films"}
        {filtered ? ` of ${total}` : ""}
        {filtered ? (
          <>
            {" · "}
            <Link href={clearHref} scroll={false} className="underline underline-offset-4 hover:text-foreground">
              Clear filters
            </Link>
          </>
        ) : null}
      </p>
      {count === 0 ? (
        <div className="rounded-lg border border-dashed border-rule px-6 py-16 text-center">
          <p className="font-serif text-2xl text-foreground">Nothing here yet.</p>
          <p className="mt-2 text-muted">No films match these filters. Try another decade or genre.</p>
          <Link
            href={clearHref}
            scroll={false}
            className="mt-6 inline-block rounded-full border border-rule px-4 py-2 text-sm text-foreground hover:bg-surface"
          >
            Show all films
          </Link>
        </div>
      ) : (
        <WatchedGrid key={queryString} initial={firstPage} query={queryString} />
      )}
    </>
  );
}
