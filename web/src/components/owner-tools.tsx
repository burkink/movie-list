"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { EditWatchedDialog } from "@/components/edit-watched-dialog";
import { MarkWatchedForm } from "@/components/mark-watched-form";
import { OwnerDialog } from "@/components/owner-dialog";
import { type PickedFilm, SearchPalette } from "@/components/search-palette";
import { authClient } from "@/lib/auth-client";

/** What changed, so client lists (the /watched grid, the Watchlist) can update without reloading. */
export type WatchedChange =
  | { type: "added"; tmdbId: number }
  | { type: "updated"; tmdbId: number; liked: boolean }
  | { type: "removed"; tmdbId: number }
  | { type: "saved"; film: PickedFilm }
  | { type: "unsaved"; tmdbId: number };

/** A button on a toast, such as Undo. */
export type ToastAction = { label: string; run: () => void };

type OwnerTools = {
  /** Only the Owner can log in (ticket 03), so any session is the Owner's. The server checks again. */
  isOwner: boolean;
  openSearch: () => void;
  openEditor: (film: PickedFilm) => void;
  /** The Mark watched form. With `seenBefore` it starts with no date instead of today's. */
  openMarkWatched: (film: PickedFilm, options?: { seenBefore?: boolean }) => void;
  /** Tell the lists what changed and show `text` as a toast, optionally with a button. */
  notify: (change: WatchedChange, text: string, action?: ToastAction) => void;
  /** Show a message for a few seconds; with a button (Undo), for 10 seconds. */
  toast: (text: string, action?: ToastAction) => void;
  /** Take the message away, for example when its Undo is no longer the latest one. */
  clearToast: () => void;
  subscribe: (listener: (change: WatchedChange) => void) => () => void;
};

const OwnerToolsContext = createContext<OwnerTools>({
  isOwner: false,
  openSearch: () => {},
  openEditor: () => {},
  openMarkWatched: () => {},
  notify: () => {},
  toast: () => {},
  clearToast: () => {},
  subscribe: () => () => {},
});

export function useOwnerTools(): OwnerTools {
  return useContext(OwnerToolsContext);
}

/** Calls `listener` after each change the Owner makes. */
export function useWatchedChanges(listener: (change: WatchedChange) => void) {
  const { subscribe } = useOwnerTools();
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => subscribe((change) => latest.current(change)), [subscribe]);
}

/**
 * The Owner's search palette (⌘K / Ctrl-K), Edit dialog and toasts. Visitors get none of it:
 * nothing renders and no shortcut is bound until a session exists.
 */
export function OwnerToolsProvider({ children }: { children: ReactNode }) {
  const { data: session } = authClient.useSession();
  const isOwner = Boolean(session);
  const [searchOpen, setSearchOpen] = useState(false);
  const [editing, setEditing] = useState<PickedFilm | null>(null);
  const [marking, setMarking] = useState<{ film: PickedFilm; seenBefore: boolean } | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string; action?: ToastAction } | null>(null);
  const listeners = useRef(new Set<(change: WatchedChange) => void>());

  const notify = useCallback((change: WatchedChange, text: string, action?: ToastAction) => {
    listeners.current.forEach((listener) => listener(change));
    setToast({ id: Date.now(), text, action });
  }, []);

  const subscribe = useCallback((listener: (change: WatchedChange) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!isOwner) return;
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setEditing(null);
        setMarking(null);
        setSearchOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOwner]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.action ? 10_000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const tools = useMemo<OwnerTools>(
    () => ({
      isOwner,
      openSearch: () => setSearchOpen(true),
      openEditor: (film) => {
        setSearchOpen(false);
        setEditing(film);
      },
      openMarkWatched: (film, { seenBefore = false } = {}) => {
        setSearchOpen(false);
        setMarking({ film, seenBefore });
      },
      notify,
      toast: (text, action) => setToast({ id: Date.now(), text, action }),
      clearToast: () => setToast(null),
      subscribe,
    }),
    [isOwner, notify, subscribe],
  );

  return (
    <OwnerToolsContext.Provider value={tools}>
      {children}
      {isOwner && searchOpen ? (
        <SearchPalette
          onClose={() => setSearchOpen(false)}
          onEdit={(film) => {
            setSearchOpen(false);
            setEditing(film);
          }}
          onAdded={(film) => {
            setSearchOpen(false);
            notify({ type: "added", tmdbId: film.tmdbId }, `Added ${film.title} to Watched.`);
          }}
          onSavedChange={(film, saved) =>
            saved
              ? notify({ type: "saved", film }, `Saved ${film.title} to the Watchlist.`)
              : notify({ type: "unsaved", tmdbId: film.tmdbId }, `Removed ${film.title} from the Watchlist.`)
          }
        />
      ) : null}
      {isOwner && marking ? (
        <OwnerDialog label={`Mark ${marking.film.title} watched`} onCancel={() => setMarking(null)}>
          <MarkWatchedForm
            key={marking.film.tmdbId}
            film={marking.film}
            seenBefore={marking.seenBefore}
            onCancel={() => setMarking(null)}
            onDone={(outcome) => {
              setMarking(null);
              if (outcome === "exists") setEditing(marking.film);
              else notify({ type: "added", tmdbId: marking.film.tmdbId }, `Added ${marking.film.title} to Watched.`);
            }}
          />
        </OwnerDialog>
      ) : null}
      {isOwner && editing ? (
        <EditWatchedDialog
          key={editing.tmdbId}
          film={editing}
          onClose={() => setEditing(null)}
          onSaved={(entry) => {
            setEditing(null);
            notify({ type: "updated", tmdbId: entry.tmdbId, liked: entry.liked }, `Saved ${entry.title}.`);
          }}
          onRemoved={() => {
            setEditing(null);
            notify({ type: "removed", tmdbId: editing.tmdbId }, `Removed ${editing.title} from Watched.`);
          }}
        />
      ) : null}
      {toast
        ? createPortal(
            <div
              key={toast.id}
              role="status"
              className="fixed inset-x-4 bottom-4 z-50 mx-auto flex w-fit max-w-md items-center gap-4 rounded-full border border-rule bg-surface px-5 py-2.5 text-sm text-foreground shadow-lg"
            >
              <span>{toast.text}</span>
              {toast.action ? (
                <button
                  type="button"
                  onClick={() => {
                    const action = toast.action!;
                    setToast(null);
                    action.run();
                  }}
                  className="shrink-0 font-medium underline underline-offset-4"
                >
                  {toast.action.label}
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </OwnerToolsContext.Provider>
  );
}

/** The nav's Search button, for the Owner only. */
export function SearchButton() {
  const { isOwner, openSearch } = useOwnerTools();
  if (!isOwner) return null;
  return (
    <button
      type="button"
      onClick={openSearch}
      aria-keyshortcuts="Meta+K Control+K"
      className="flex items-center gap-2 rounded-full border border-rule px-3 py-1.5 text-sm text-muted transition-colors hover:text-foreground"
    >
      Search
      <kbd className="hidden font-sans text-xs sm:inline">⌘K</kbd>
    </button>
  );
}

/** Edit on a Watched card, for the Owner only. Sits over the poster, outside the card's link. */
export function CardEditButton({ film }: { film: PickedFilm }) {
  const { isOwner, openEditor } = useOwnerTools();
  if (!isOwner) return null;
  return (
    <button
      type="button"
      onClick={() => openEditor(film)}
      aria-label={`Edit ${film.title}`}
      className="absolute top-2 right-2 z-10 rounded-full bg-black/70 px-2.5 py-1 text-xs text-white opacity-0 backdrop-blur transition-opacity group-hover/card:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
    >
      Edit
    </button>
  );
}
