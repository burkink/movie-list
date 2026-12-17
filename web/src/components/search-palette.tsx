"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";

import { addWatchedFilm, searchFilms, type SearchResult } from "@/app/actions/watched";
import { OwnerDialog } from "@/components/owner-dialog";
import { WatchedForm } from "@/components/watched-form";
import { localToday } from "@/lib/watched-input";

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

/**
 * The Owner's ⌘K palette: search TMDB, then mark a film watched or edit one already watched.
 * Keyboard first: type, ↑/↓ to move, Enter to choose, Esc to go back or close.
 */
export function SearchPalette({
  onClose,
  onEdit,
  onAdded,
}: {
  onClose: () => void;
  onEdit: (film: PickedFilm) => void;
  onAdded: (film: PickedFilm) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState<SearchResult | null>(null);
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
    document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, id]);

  function choose(result: SearchResult | undefined) {
    if (!result) return;
    if (result.status?.status === "watched") onEdit(result);
    else setAdding(result);
  }

  const hasQuery = query.trim().length > 0;
  const message = !hasQuery
    ? "Type a film title to search TMDB."
    : error
      ? error
      : searching && results.length === 0
        ? "Searching…"
        : !searching && results.length === 0
          ? "No films found."
          : null;

  return (
    <OwnerDialog label="Search films" placement="top" onCancel={() => (adding ? setAdding(null) : onClose())}>
      {adding ? (
        <div className="p-5 sm:p-6">
          <div className="mb-6 flex items-center gap-4">
            <Thumb film={adding} size="md" />
            <div className="min-w-0">
              <p className="text-xs tracking-widest text-muted uppercase">Mark watched</p>
              <h2 className="mt-1 font-serif text-2xl leading-tight">
                {adding.title}
                {adding.year ? <span className="text-muted"> ({adding.year})</span> : null}
              </h2>
            </div>
          </div>
          <WatchedForm
            initial={{ liked: false, watchedOn: localToday(), comment: null }}
            submitLabel="Add to Watched"
            onCancel={() => setAdding(null)}
            onSubmit={async (value) => {
              const res = await addWatchedFilm(adding.tmdbId, value);
              if (!res.ok) return res.error;
              if (res.value === "exists") onEdit(adding);
              else onAdded(adding);
              return null;
            }}
          />
        </div>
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
              aria-controls={`${id}-results`}
              aria-activedescendant={results.length > 0 ? `${id}-option-${active}` : undefined}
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
                  choose(results[active]);
                }
              }}
              className="w-full bg-transparent py-4 text-base text-foreground outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
            {searching ? <span className="shrink-0 text-xs text-muted">Searching…</span> : null}
          </div>

          <ul id={`${id}-results`} role="listbox" aria-label="Results" className="max-h-[55vh] overflow-y-auto p-2">
            {results.map((result, i) => (
              <li
                key={result.tmdbId}
                id={`${id}-option-${i}`}
                role="option"
                aria-selected={i === active}
                onClick={() => choose(result)}
                onMouseMove={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 ${i === active ? "bg-surface" : ""}`}
              >
                <Thumb film={result} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">{result.title}</span>
                  <span className="text-xs text-muted">{result.year ?? "Year unknown"}</span>
                </span>
                <Badge result={result} />
                <span className={`shrink-0 text-xs ${i === active ? "text-foreground" : "text-muted"}`}>
                  {result.status?.status === "watched" ? "Edit" : "Mark watched"}
                </span>
              </li>
            ))}
          </ul>
          {message ? (
            <p role="status" className="px-5 pb-5 text-sm text-muted">
              {message}
            </p>
          ) : null}
          <p className="hidden border-t border-rule px-5 py-2.5 text-xs text-muted sm:block">
            ↑ ↓ to move · Enter to choose · Esc to close
          </p>
        </div>
      )}
    </OwnerDialog>
  );
}
