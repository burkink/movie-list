"use client";

import Link from "next/link";
import { useTransition } from "react";

import { refreshRecommendations } from "@/app/actions/recommendations";
import { Poster } from "@/components/film-card";
import { useOwnerTools } from "@/components/owner-tools";
import { TimeAgo } from "@/components/time-ago";
import type { RecCard, RecRow } from "@/lib/recs-mutations";

const ROW_SIZE = 12;
const CARD = "w-32 shrink-0 snap-start sm:w-36 lg:w-40";

/**
 * The rows of 01 Recommendations. Everyone sees the latest Batch of each row; the Owner also gets
 * Refresh, which shows card-shaped placeholders until the new rows arrive.
 */
export function Recommendations({ newReleases }: { newReleases: RecRow | null }) {
  const { isOwner, toast } = useOwnerTools();
  const [refreshing, startRefresh] = useTransition();

  function refresh() {
    startRefresh(async () => {
      const res = await refreshRecommendations();
      if (!res.ok) {
        toast(res.error);
        return;
      }
      const row = res.value.newReleases;
      if (!row.ok) {
        toast(`Couldn't refresh New releases: ${row.reason}.${newReleases ? " Showing the previous set." : ""}`);
      }
    });
  }

  return (
    <div className="space-y-12">
      {isOwner ? (
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="rounded-full border border-rule px-4 py-2 text-sm text-foreground transition-colors hover:border-foreground disabled:opacity-50"
          >
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
          <span className="text-sm">Picks a new set for each row.</span>
        </div>
      ) : null}

      <RecommendationRow
        id="new-releases"
        title="New releases"
        about="From 2024 on, like films I liked recently, via TMDB."
        row={newReleases}
        loading={refreshing}
        empty={
          isOwner
            ? "No picks yet. Refresh to get 12 films from 2024 on, picked from films you liked."
            : "New picks are on their way."
        }
      />
    </div>
  );
}

function RecommendationRow({
  id,
  title,
  about,
  row,
  loading,
  empty,
}: {
  id: string;
  title: string;
  about: string;
  row: RecRow | null;
  loading: boolean;
  empty: string;
}) {
  return (
    <section aria-labelledby={`${id}-title`} aria-busy={loading}>
      <div className="mb-5">
        <h3 id={`${id}-title`} className="font-serif text-2xl text-foreground sm:text-3xl">
          {title}
        </h3>
        <p className="mt-1 text-sm">
          {about}
          {row ? (
            <>
              {" "}
              Refreshed <TimeAgo iso={row.createdAt} />.
            </>
          ) : null}
        </p>
      </div>

      {loading ? (
        <ul aria-label={`Loading ${title}`} className="-mx-1 flex gap-3 overflow-x-hidden px-1 pb-3">
          {Array.from({ length: ROW_SIZE }, (_, i) => (
            <li key={i} className={CARD}>
              <div className="aspect-[2/3] w-full animate-pulse rounded-lg bg-surface" />
              <div className="mt-2 h-4 w-3/4 animate-pulse rounded bg-surface" />
              <div className="mt-1.5 h-3 w-1/3 animate-pulse rounded bg-surface" />
            </li>
          ))}
        </ul>
      ) : row && row.items.length > 0 ? (
        <ul className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-1 px-1 pb-3">
          {row.items.map((film) => (
            <li key={film.tmdbId} className={CARD}>
              <RecommendationCard film={film} />
            </li>
          ))}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
    </section>
  );
}

function RecommendationCard({ film }: { film: RecCard }) {
  return (
    <Link
      href={`/film/${film.tmdbId}`}
      scroll={false}
      className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
    >
      <figure className="transition-opacity group-hover:opacity-85">
        <Poster title={film.title} year={film.year} posterPath={film.posterPath} />
        <figcaption className="mt-2 text-sm leading-snug">
          <span className="line-clamp-2 text-foreground">{film.title}</span>
          <span className="text-muted">{film.year ?? "—"}</span>
        </figcaption>
      </figure>
    </Link>
  );
}
