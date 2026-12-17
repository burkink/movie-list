import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { FilmDetails } from "@/components/film-details";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { parseTmdbId } from "@/lib/film-query";
import { filmMetadata, getFilm } from "@/lib/films";
import { getRecentWatched } from "@/lib/watched";

/** Prerender the films shown on the main page; others render on first visit and are cached. */
export async function generateStaticParams() {
  const recent = await getRecentWatched();
  return recent.map((film) => ({ tmdbId: String(film.tmdbId) }));
}

async function filmFromParams(params: PageProps<"/film/[tmdbId]">["params"]) {
  const tmdbId = parseTmdbId((await params).tmdbId);
  return tmdbId === null ? null : getFilm(tmdbId);
}

export async function generateMetadata({ params }: PageProps<"/film/[tmdbId]">): Promise<Metadata> {
  return filmMetadata(await filmFromParams(params));
}

export default async function FilmPage({ params }: PageProps<"/film/[tmdbId]">) {
  const film = await filmFromParams(params);
  if (!film) notFound();

  return (
    <>
      <SiteNav />
      <main id="top" className="mx-auto max-w-6xl px-5 pt-12 pb-24 sm:px-8 sm:pt-16">
        <Link href="/watched" className="text-sm text-muted transition-colors hover:text-foreground">
          ← All watched films
        </Link>
        <div className="mt-8">
          <FilmDetails film={film} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
