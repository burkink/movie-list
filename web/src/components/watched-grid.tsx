"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { FilmCard } from "@/components/film-card";
import type { WatchedCard, WatchedPage } from "@/lib/watched-query";

/** The Watched poster grid. The first page comes from the server; more load on scroll. */
export function WatchedGrid({ initial }: { initial: WatchedPage }) {
  const [items, setItems] = useState<WatchedCard[]>(initial.items);
  const [cursor, setCursor] = useState<string | null>(initial.nextCursor);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const sentinel = useRef<HTMLDivElement>(null);

  const loadMore = useCallback(async () => {
    if (!cursor || state === "loading") return;
    setState("loading");
    try {
      const res = await fetch(`/api/watched?cursor=${encodeURIComponent(cursor)}`);
      if (!res.ok) throw new Error(String(res.status));
      const page: WatchedPage = await res.json();
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
      setState("idle");
    } catch {
      setState("error");
    }
  }, [cursor, state]);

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
      <ul className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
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
