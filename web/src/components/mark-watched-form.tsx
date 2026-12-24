"use client";

import { addWatchedFilm } from "@/app/actions/watched";
import { type PickedFilm, Thumb } from "@/components/search-palette";
import { WatchedForm } from "@/components/watched-form";
import { localToday } from "@/lib/watched-input";

/**
 * "Mark watched" for a search result, a Watchlist film or a Recommendation: Liked, date and comment.
 * A saved film turns into a Watched film in place.
 */
export function MarkWatchedForm({
  film,
  seenBefore = false,
  onCancel,
  onDone,
}: {
  film: PickedFilm;
  /** Probably seen some time ago: start with no date instead of today's. */
  seenBefore?: boolean;
  onCancel: () => void;
  /** "exists" when the film was already watched: nothing changed, open Edit instead. */
  onDone: (outcome: "added" | "exists") => void;
}) {
  return (
    <div className="p-5 sm:p-6">
      <div className="mb-6 flex items-center gap-4">
        <Thumb film={film} size="md" />
        <div className="min-w-0">
          <p className="text-xs tracking-widest text-muted uppercase">Mark watched</p>
          <h2 className="mt-1 font-serif text-2xl leading-tight">
            {film.title}
            {film.year ? <span className="text-muted"> ({film.year})</span> : null}
          </h2>
        </div>
      </div>
      <WatchedForm
        initial={{ liked: false, watchedOn: seenBefore ? null : localToday(), comment: null }}
        submitLabel="Add to Watched"
        onCancel={onCancel}
        onSubmit={async (value) => {
          const res = await addWatchedFilm(film.tmdbId, value);
          if (!res.ok) return res.error;
          onDone(res.value);
          return null;
        }}
      />
    </div>
  );
}
