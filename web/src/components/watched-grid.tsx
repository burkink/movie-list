"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { FilmCard, WATCHED_GRID_CLASS } from "@/components/film-card";
import { useWatchedChanges } from "@/components/owner-tools";
import type { WatchedCard, WatchedPage } from "@/lib/watched-query";

/**
 * The Watched poster grid. The first page comes from the server; more load on scroll.
 * `query` is the view's sort and filters as a URL query, so further pages stay within it.
 * Give the grid a `key` per view, so changing sort or filters starts again from page one.
 */
export function WatchedGrid({ initial, query = "" }: { initial: WatchedPage; query?: string }) {
  const [items, setItems] = useState<WatchedCard[]>(initial.items);
  const [cursor, setCursor] = useState<string | null>(initial.nextCursor);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [shown, setShown] = useState(initial);
  const sentinel = useRef<HTMLDivElement>(null);

  // After the Owner changes something, the server sends a fresh first page. Put it on top and keep
  // the cards already loaded further down, so the scroll position and loaded pages survive.
  if (initial !== shown) {
    const fresh = new Set(initial.items.map((f) => f.tmdbId));
    setShown(initial);
    setItems((prev) => [...initial.items, ...prev.filter((f) => !fresh.has(f.tmdbId))]);
    if (cursor === shown.nextCursor) setCursor(initial.nextCursor);
  }

  // Edits and removals show at once, wherever the card is in the list.
  useWatchedChanges((change) => {
    if (change.type === "removed") setItems((prev) => prev.filter((f) => f.tmdbId !== change.tmdbId));
    if (change.type === "updated") {
      setItems((prev) => prev.map((f) => (f.tmdbId === change.tmdbId ? { ...f, liked: change.liked } : f)));
    }
  });

  const loadMore = useCallback(async () => {
    if (!cursor || state === "loading") return;
    setState("loading");
    try {
      const params = new URLSearchParams(query);
      params.set("cursor", cursor);
      const res = await fetch(`/api/watched?${params}`);
      if (!res.ok) throw new Error(String(res.status));
      const page: WatchedPage = await res.json();
      // Skip cards already shown: a removal can shift a card from the next page onto this one.
      setItems((prev) => {
        const have = new Set(prev.map((f) => f.tmdbId));
        return [...prev, ...page.items.filter((f) => !have.has(f.tmdbId))];
      });
      setCursor(page.nextCursor);
      setState("idle");
    } catch {
      setState("error");
    }
  }, [cursor, state, query]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || state !== "idle") return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && loadMore(), {
      rootMargin: "800px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [cursor, state, loadMore]);

  return (
    <>
      <ul className={WATCHED_GRID_CLASS}>
        {items.map((film) => (
          <li key={film.tmdbId}>
            <FilmCard film={film} />
          </li>
        ))}
      </ul>
      <div ref={sentinel} className="mt-10 flex justify-center text-sm text-muted" aria-live="polite">
        {state === "loading" ? "Loading more films…" : null}
        {state === "error" ? (
          <button type="button" onClick={loadMore} className="rounded-full border border-rule px-3 py-1.5 hover:text-foreground">
            Couldn&rsquo;t load more. Try again
          </button>
        ) : null}
        {!cursor && items.length > 0 ? "That’s all of them." : null}
      </div>
    </>
  );
}
