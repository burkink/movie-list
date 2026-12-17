import type { Metadata } from "next";
import { Suspense } from "react";

import { FilmDetails } from "@/components/film-details";
import { FilmModal } from "@/components/film-modal";
import { parseTmdbId } from "@/lib/film-query";
import { filmMetadata, getFilm } from "@/lib/films";

const HEADING_ID = "film-modal-title";

/** The tab shows the Film's title while its modal is open. */
export async function generateMetadata({ params }: PageProps<"/film/[tmdbId]">): Promise<Metadata> {
  const tmdbId = parseTmdbId((await params).tmdbId);
  return filmMetadata(tmdbId === null ? null : await getFilm(tmdbId));
}

/** A Film opened from a card: the same details as /film/[tmdbId], in a modal over the page. */
export default function FilmModalPage({ params }: PageProps<"/film/[tmdbId]">) {
  return (
    <FilmModal labelledBy={HEADING_ID}>
      <Suspense fallback={<p className="py-24 text-center text-muted">Loading film…</p>}>
        <ModalFilm params={params} />
      </Suspense>
    </FilmModal>
  );
}

async function ModalFilm({ params }: Pick<PageProps<"/film/[tmdbId]">, "params">) {
  const tmdbId = parseTmdbId((await params).tmdbId);
  const film = tmdbId === null ? null : await getFilm(tmdbId);
  if (!film) {
    return (
      <p id={HEADING_ID} className="py-24 text-center text-muted">
        This film isn&rsquo;t in the list.
      </p>
    );
  }
  return (
    <>
      <FilmDetails film={film} headingId={HEADING_ID} as="h2" />
      <p className="mt-8 border-t border-rule pt-4 text-sm">
        {/* A plain link: a full page load shows the standalone page rather than the modal. */}
        <a href={`/film/${film.tmdbId}`} className="text-muted underline underline-offset-4 hover:text-foreground">
          Open as a page
        </a>
      </p>
    </>
  );
}
