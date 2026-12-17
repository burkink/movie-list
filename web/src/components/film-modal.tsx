"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A Film page opened over the current page (an intercepted route). A native <dialog> gives
 * the top layer, a focus trap and Escape for free. Closing goes back in history, so the page
 * underneath keeps its scroll position and loaded cards.
 */
export function FilmModal({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);

  // Open on show, close on hide. Next keeps a route it navigates away from mounted but hidden
  // (React Activity), which runs this cleanup; without close() the hidden dialog would stay
  // modal and keep the page underneath from scrolling. Forward navigation shows it again.
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault(); // Escape: let the router close it, so history stays in step
        router.back();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) router.back(); // click on the backdrop
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-4xl overflow-y-auto rounded-xl border border-rule bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="relative p-5 sm:p-8">
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Close"
          className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface hover:text-foreground"
        >
          ✕
        </button>
        {children}
      </div>
    </dialog>
  );
}
