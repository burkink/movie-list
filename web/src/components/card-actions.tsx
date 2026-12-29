"use client";

import { type ReactNode, useRef } from "react";

import { actOnRecommendation, type CardAction, undoRecommendationAction } from "@/app/actions/recommendations";
import { useOwnerTools } from "@/components/owner-tools";
import type { PriorState } from "@/lib/dismissals";
import type { RecCard } from "@/lib/recs-mutations";

/**
 * Save / Not now / Not interested with Undo, for Recommendation cards and Plot matches. `apply`
 * shows the change in the list at once and returns how to take it back, for when the action fails.
 * `restore` shows the state that Undo put the Film back to.
 */
export function useCardActions({
  apply,
  restore,
}: {
  apply: (film: RecCard, action: CardAction) => () => void;
  restore: (film: RecCard, prior: PriorState) => void;
}) {
  const { toast, clearToast, notify } = useOwnerTools();
  const latest = useRef(0);

  async function undo(film: RecCard, action: CardAction, prior: PriorState) {
    const res = await undoRecommendationAction(film.tmdbId, prior);
    if (!res.ok) {
      toast(res.error);
      return;
    }
    restore(film, prior);
    if (action === "save" && !prior.watchlistSince) notify({ type: "unsaved", tmdbId: film.tmdbId }, "Undone.");
    else if (action !== "save" && prior.watchlistSince) notify({ type: "saved", film }, "Undone.");
    else toast("Undone.");
  }

  return async function act(film: RecCard, action: CardAction) {
    // Undo must always mean the last thing the Owner did, also while the server is still answering.
    const turn = ++latest.current;
    clearToast();
    const takeBack = apply(film, action);
    const res = await actOnRecommendation(film.tmdbId, action);
    if (!res.ok) {
      takeBack();
      toast(res.error);
      return;
    }
    const prior = res.value;
    const undoButton = turn === latest.current ? { label: "Undo", run: () => undo(film, action, prior) } : undefined;
    if (action === "save") {
      notify({ type: "saved", film }, `Saved ${film.title} to the Watchlist.`, undoButton);
      return;
    }
    const text =
      action === "snooze" ? `Not now: ${film.title} is snoozed for 90 days.` : `${film.title} won't be recommended again.`;
    if (prior.watchlistSince) notify({ type: "unsaved", tmdbId: film.tmdbId }, text, undoButton);
    else toast(text, undoButton);
  };
}

/** The Owner's buttons on a Film they haven't watched. */
export function CardActions({
  film,
  saved = false,
  onAct,
  onWatched,
  className = "",
}: {
  film: RecCard;
  /** Already on the Watchlist, so there is nothing to save. */
  saved?: boolean;
  onAct: (film: RecCard, action: CardAction) => void;
  onWatched: (film: RecCard) => void;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap gap-x-3 ${className}`}>
      {saved ? null : (
        <CardButton label={`Save ${film.title} to the Watchlist`} onClick={() => onAct(film, "save")} strong>
          Save
        </CardButton>
      )}
      <CardButton label={`Mark ${film.title} watched`} onClick={() => onWatched(film)} strong>
        Watched
      </CardButton>
      <CardButton label={`Not now: snooze ${film.title} for 90 days`} onClick={() => onAct(film, "snooze")}>
        Not now
      </CardButton>
      <CardButton label={`Not interested in ${film.title}`} onClick={() => onAct(film, "never")}>
        Not interested
      </CardButton>
    </div>
  );
}

function CardButton({
  label,
  onClick,
  strong = false,
  children,
}: {
  label: string;
  onClick: () => void;
  strong?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`${strong ? "text-foreground" : "text-muted"} min-h-6 underline-offset-4 hover:text-foreground hover:underline`}
    >
      {children}
    </button>
  );
}
