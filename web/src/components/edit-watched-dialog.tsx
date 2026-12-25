"use client";

import { useEffect, useState, useTransition } from "react";

import { getWatchedEntry, removeWatchedFilm, updateWatchedFilm } from "@/app/actions/watched";
import { OwnerDialog } from "@/components/owner-dialog";
import { type PickedFilm, Thumb } from "@/components/search-palette";
import { WatchedForm } from "@/components/watched-form";
import type { WatchedEntry } from "@/lib/watched-mutations";

/** Edit the Owner's verdict, date and comment on a Watched film, or remove it after a confirmation. */
export function EditWatchedDialog({
  film,
  onClose,
  onSaved,
  onRemoved,
}: {
  film: PickedFilm;
  onClose: () => void;
  onSaved: (entry: WatchedEntry) => void;
  onRemoved: () => void;
}) {
  const [entry, setEntry] = useState<WatchedEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, startRemoving] = useTransition();

  useEffect(() => {
    let live = true;
    getWatchedEntry(film.tmdbId).then((res) => {
      if (!live) return;
      if (res.ok) setEntry(res.value);
      else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, [film.tmdbId]);

  const shown = entry ?? film;

  return (
    <OwnerDialog label={`Edit ${film.title}`} onCancel={onClose}>
      <div className="p-5 sm:p-6">
        <div className="mb-6 flex items-center gap-4">
          <Thumb film={shown} size="md" />
          <div className="min-w-0">
            <p className="text-xs tracking-widest text-muted uppercase">Edit Watched film</p>
            <h2 className="mt-1 font-serif text-2xl leading-tight">
              {shown.title}
              {shown.year ? <span className="text-muted"> ({shown.year})</span> : null}
            </h2>
          </div>
        </div>

        {confirming ? (
          <div role="alertdialog" aria-label="Confirm removal" className="space-y-4">
            <p>
              Remove <strong>{shown.title}</strong> from Watched? Your verdict, date and comment are deleted.
            </p>
            {error ? (
              <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                {error}
              </p>
            ) : null}
            <div className="flex gap-3">
              <button
                type="button"
                disabled={removing}
                onClick={() =>
                  startRemoving(async () => {
                    const res = await removeWatchedFilm(film.tmdbId);
                    if (res.ok) onRemoved();
                    else setError(res.error);
                  })
                }
                className="rounded-full bg-red-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {removing ? "Removing…" : "Remove"}
              </button>
              <button type="button" autoFocus onClick={() => setConfirming(false)} className="rounded-full px-3 py-2 text-sm text-muted hover:text-foreground">
                Keep it
              </button>
            </div>
          </div>
        ) : entry ? (
          <WatchedForm
            initial={entry}
            submitLabel="Save"
            onCancel={onClose}
            onSubmit={async (value) => {
              const res = await updateWatchedFilm(film.tmdbId, value);
              if (!res.ok) return res.error;
              onSaved(res.value);
              return null;
            }}
            extra={
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setConfirming(true);
                }}
                className="rounded-full px-3 py-2 text-sm text-red-700 hover:underline dark:text-red-400"
              >
                Remove…
              </button>
            }
          />
        ) : error ? (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        ) : (
          <p className="text-sm text-muted">Loading…</p>
        )}
      </div>
    </OwnerDialog>
  );
}
