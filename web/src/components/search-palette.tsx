"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";

import { saveFilm, searchFilms, type SearchResult, unsaveFilm } from "@/app/actions/watched";
import { MarkWatchedForm } from "@/components/mark-watched-form";
import { OwnerDialog } from "@/components/owner-dialog";

const THUMB = "https://image.tmdb.org/t/p/w92";
const DEBOUNCE_MS = 250;

export type PickedFilm = { tmdbId: number; title: string; year: number | null; posterPath: string | null };

export function Thumb({ film, size = "sm" }: { film: PickedFilm; size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-12 w-8" : "h-24 w-16";
  return film.posterPath ? (
    <Image
      src={`${THUMB}${film.posterPath}`}
      alt=""
      width={92}
      height={138}
      unoptimized
      className={`${box} shrink-0 rounded bg-surface object-cover`}
    />
  ) : (
    <span aria-hidden className={`${box} shrink-0 rounded bg-surface`} />
  );
}

function Badge({ result }: { result: SearchResult }) {
  if (result.status?.status === "watched") {
    return (
      <span className="rounded-full border border-rule px-2 py-0.5 text-xs text-muted">
        Watched{result.status.liked ? " · 👍" : ""}
      </span>
    );
  }
  if (result.status?.status === "watchlist") {
    return <span className="rounded-full border border-rule px-2 py-0.5 text-xs text-muted">Saved</span>;
  }
  return null;
}

/** The second action on a result: Save it to the Watchlist, or Remove it from there. */
function secondaryAction(result: SearchResult): "Save" | "Remove" | null {
  if (result.status?.status === "watched") return null;
  return result.status?.status === "watchlist" ? "Remove" : "Save";
}

/**
 * The Owner's ⌘K palette: search TMDB, then mark a film watched, edit one already watched, or save
 * one to the Watchlist. Keyboard first: type, ↑/↓ to move, Enter to choose, Shift-Enter to save or
 * remove, Esc to go back or close.
 */
export function SearchPalette({
  onClose,
  onEdit,
  onAdded,
  onSavedChange,
}: {
  onClose: () => void;
  onEdit: (film: PickedFilm) => void;
  onAdded: (film: PickedFilm) => void;
  /** After a film is saved to the Watchlist or removed from it. */
  onSavedChange: (film: PickedFilm, saved: boolean) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const latest = useRef(0);

  function changeQuery(value: string) {
    setQuery(value);
    setActive(0);
    if (!value.trim()) {
      latest.current += 1; // drop any answer still on its way
      setResults([]);
      setSearching(false);
      setError(null);
    }
  }

  // Search as the Owner types, 250 ms after the last keystroke. Only the newest answer is shown.
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    const request = ++latest.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      const res = await searchFilms(q);
      if (request !== latest.current) return;
      setSearching(false);
      if (res.ok) {
        setResults(res.value);
        setError(null);
      } else {
        setError(res.error);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    document.getElementById(`${id}-row-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, id]);

  function choose(result: SearchResult | undefined) {
    if (!result) return;
    if (result.status?.status === "watched") onEdit(result);
    else setAdding(result);
  }

  // Save or Remove stays in the palette, so the Owner can save several films in a row.
  async function toggleSaved(result: SearchResult | undefined) {
    const action = result && secondaryAction(result);
    if (!result || !action || busy !== null) return;
    setBusy(result.tmdbId);
    const res = action === "Save" ? await saveFilm(result.tmdbId) : await unsaveFilm(result.tmdbId);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    const saved = action === "Save";
    setResults((prev) =>
      prev.map((r) =>
        r.tmdbId === result.tmdbId ? { ...r, status: saved ? { status: "watchlist", liked: null } : null } : r,
      ),
    );
    onSavedChange(result, saved);
  }

  const hasQuery = query.trim().length > 0;
  const message = !hasQuery
    ? "Type a film title to search TMDB."
    : error && results.length === 0
      ? error
      : searching && results.length === 0
        ? "Searching…"
        : !searching && results.length === 0
          ? "No films found."
          : null;

  return (
    <OwnerDialog label="Search films" placement="top" onCancel={() => (adding ? setAdding(null) : onClose())}>
      {adding ? (
        <MarkWatchedForm
          film={adding}
          onCancel={() => setAdding(null)}
          onDone={(outcome) => (outcome === "exists" ? onEdit(adding) : onAdded(adding))}
        />
      ) : (
        <div>
          <div className="flex items-center gap-3 border-b border-rule px-4">
            <span aria-hidden className="text-muted">
              ⌕
            </span>
            <input
              autoFocus
              type="search"
              role="combobox"
              aria-label="Search TMDB by title"
              aria-expanded={results.length > 0}
              aria-haspopup="grid"
              aria-controls={`${id}-results`}
              aria-activedescendant={results.length > 0 ? `${id}-row-${active}` : undefined}
              aria-autocomplete="list"
              placeholder="Search films…"
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActive((a) => Math.min(a + 1, results.length - 1));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  if (event.shiftKey) toggleSaved(results[active]);
                  else choose(results[active]);
                }
              }}
              className="w-full bg-transparent py-4 text-base text-foreground outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
            {searching ? <span className="shrink-0 text-xs text-muted">Searching…</span> : null}
          </div>

          {/* A grid, not a listbox: a listbox option may not contain a button. */}
          <div id={`${id}-results`} role="grid" aria-label="Results" className="max-h-[55vh] overflow-y-auto p-2">
            {results.map((result, i) => (
              <div
                key={result.tmdbId}
                id={`${id}-row-${i}`}
                role="row"
                aria-selected={i === active}
                onClick={() => choose(result)}
                onMouseMove={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 ${i === active ? "bg-surface" : ""}`}
              >
                <span role="gridcell" className="flex min-w-0 flex-1 items-center gap-3">
                  <Thumb film={result} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-foreground">{result.title}</span>
                    <span className="text-xs text-muted">{result.year ?? "Year unknown"}</span>
                  </span>
                  <Badge result={result} />
                </span>
                <span
                  role="gridcell"
                  className="flex shrink-0 flex-col items-end gap-1 text-xs sm:flex-row sm:items-center sm:gap-3"
                >
                  <span className={i === active ? "text-foreground" : "text-muted"}>
                    {result.status?.status === "watched" ? "Edit" : "Mark watched"}
                  </span>
                  {secondaryAction(result) ? (
                    // The keyboard path is Shift-Enter on the active result, so the button stays out of the Tab order.
                    <button
                      type="button"
                      tabIndex={-1}
                      disabled={busy !== null}
                      aria-label={`${secondaryAction(result)} ${result.title}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleSaved(result);
                      }}
                      className="rounded-full border border-rule px-2 py-0.5 text-muted hover:border-foreground hover:text-foreground disabled:opacity-50"
                    >
                      {busy === result.tmdbId ? "…" : secondaryAction(result)}
                    </button>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
          {error && results.length > 0 ? (
            <p role="alert" className="px-5 pb-3 text-sm text-red-700 dark:text-red-400">
              {error}
            </p>
          ) : null}
          {message ? (
            <p role="status" className="px-5 pb-5 text-sm text-muted">
              {message}
            </p>
          ) : null}
          <p className="hidden border-t border-rule px-5 py-2.5 text-xs text-muted sm:block">
            ↑ ↓ to move · Enter to choose · ⇧ Enter to save or remove · Esc to close
          </p>
        </div>
      )}
    </OwnerDialog>
  );
}
