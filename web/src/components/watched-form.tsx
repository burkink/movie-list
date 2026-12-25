"use client";

import { useId, useState, useTransition, type ReactNode } from "react";

import { COMMENT_MAX, localToday, type WatchedInput } from "@/lib/watched-input";

/** Liked, watch date and comment, shared by "add to Watched" and Edit. */
export function WatchedForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  extra,
}: {
  initial: WatchedInput;
  submitLabel: string;
  /** Resolves to an error message, or null when saved. */
  onSubmit: (value: WatchedInput) => Promise<string | null>;
  onCancel: () => void;
  extra?: ReactNode;
}) {
  const id = useId();
  const [liked, setLiked] = useState(initial.liked);
  const [watchedOn, setWatchedOn] = useState(initial.watchedOn ?? "");
  const [comment, setComment] = useState(initial.comment ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        startTransition(async () => {
          const message = await onSubmit({ liked, watchedOn: watchedOn || null, comment: comment || null });
          if (message) setError(message);
        });
      }}
      className="space-y-5"
    >
      <label className="flex w-fit cursor-pointer items-center gap-3 rounded-full border border-rule px-4 py-2 text-sm has-checked:border-foreground has-checked:text-foreground">
        <input
          type="checkbox"
          autoFocus
          checked={liked}
          onChange={(event) => setLiked(event.target.checked)}
          className="size-4 accent-current"
        />
        <span>
          <span aria-hidden>👍 </span>Liked it
        </span>
      </label>

      <div className="space-y-1.5">
        <label htmlFor={`${id}-date`} className="block text-sm text-muted">
          Watched on
        </label>
        <div className="flex items-center gap-3">
          <input
            id={`${id}-date`}
            type="date"
            value={watchedOn}
            max={localToday()}
            onChange={(event) => setWatchedOn(event.target.value)}
            className="rounded-lg border border-rule bg-surface px-3 py-2 text-sm text-foreground"
          />
          {watchedOn ? (
            <button type="button" onClick={() => setWatchedOn("")} className="text-sm text-muted hover:text-foreground">
              Clear date
            </button>
          ) : (
            <span className="text-sm text-muted">No date</span>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={`${id}-comment`} className="block text-sm text-muted">
          Comment <span className="text-xs">· only you see this</span>
        </label>
        <textarea
          id={`${id}-comment`}
          value={comment}
          maxLength={COMMENT_MAX}
          rows={4}
          onChange={(event) => setComment(event.target.value)}
          className="w-full resize-y rounded-lg border border-rule bg-surface px-3 py-2 text-sm text-foreground"
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background transition-opacity disabled:opacity-50"
        >
          {pending ? "Saving…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} className="rounded-full px-3 py-2 text-sm text-muted hover:text-foreground">
          Cancel
        </button>
        {extra ? <div className="ml-auto">{extra}</div> : null}
      </div>
    </form>
  );
}
