"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  actOnRecommendation,
  type CardAction,
  endDismissal,
  getActedOn,
  getDismissed,
  undoRecommendationAction,
} from "@/app/actions/recommendations";
import { Poster } from "@/components/film-card";
import { OwnerDialog } from "@/components/owner-dialog";
import { useOwnerTools, useWatchedChanges } from "@/components/owner-tools";
import { Thumb } from "@/components/search-palette";
import { TimeAgo } from "@/components/time-ago";
import type { DismissedFilm, PriorState } from "@/lib/dismissals";
import type { RecCard, RecRow } from "@/lib/recs-mutations";
import type { RowName, RowOutcome } from "@/lib/row-refresh";
import { formatDay } from "@/lib/time-ago";

const ROW_SIZE = 12;
const CARD = "w-32 shrink-0 snap-start sm:w-36 lg:w-40";

const ROW_NAMES: readonly RowName[] = ["for-you", "new-releases"];
const TITLES: Record<RowName, string> = { "for-you": "For you", "new-releases": "New releases" };

/** The page's row, or the one a Refresh just returned if that is newer. */
function latest(row: RecRow | null, refreshed: RecRow | undefined): RecRow | null {
  return refreshed && (!row || Date.parse(refreshed.createdAt) > Date.parse(row.createdAt)) ? refreshed : row;
}

async function requestRefresh(name: RowName): Promise<RowOutcome> {
  try {
    const res = await fetch(`/api/refresh/${name}`, { method: "POST" });
    return (await res.json()) as RowOutcome;
  } catch {
    return { ok: false, reason: "the site didn't answer" };
  }
}

const isNothing = (prior: PriorState) => !prior.watchlistSince && !prior.dismissal;

/**
 * The rows of 01 Recommendations. Everyone sees the latest Batch of each row. The Owner also gets
 * Refresh, which updates the rows in parallel, each showing card-shaped placeholders until its own
 * new Batch arrives or fails; Save / Not now / Not interested on each card, with Undo; Watched, which
 * opens the Mark watched form; and the Dismissed drawer. Acting on a card hides it from the Owner's
 * view only: a Refresh is the only thing that replaces a row (spec §5.3).
 */
export function Recommendations(props: { forYou: RecRow | null; newReleases: RecRow | null }) {
  const router = useRouter();
  const { isOwner, toast, notify, openMarkWatched } = useOwnerTools();
  const [refreshing, setRefreshing] = useState<ReadonlySet<RowName>>(new Set());
  const [refreshed, setRefreshed] = useState<Partial<Record<RowName, RecRow>>>({});
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);
  // A card brought back by Undo or the drawer: scrolled into view, or scroll snapping could keep
  // the row on its neighbour and leave it off-screen.
  const [reveal, setReveal] = useState<{ tmdbId: number } | null>(null);

  const rows: Record<RowName, RecRow | null> = {
    "for-you": latest(props.forYou, refreshed["for-you"]),
    "new-releases": latest(props.newReleases, refreshed["new-releases"]),
  };

  const hide = (id: number) => setHidden((prev) => new Set(prev).add(id));
  const unhide = (id: number) =>
    setHidden((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

  // Marking a film watched, here or anywhere else on the page, takes its card out of the rows;
  // removing it from Watched brings the card back.
  useWatchedChanges((change) => {
    if (change.type === "added") hide(change.tmdbId);
    else if (change.type === "removed") unhide(change.tmdbId);
  });

  // After a reload, keep hiding the cards the Owner has already acted on.
  const rowIds = ROW_NAMES.flatMap((name) => rows[name]?.items.map((f) => f.tmdbId) ?? []).join(",");
  useEffect(() => {
    if (!isOwner || !rowIds) return;
    let live = true;
    getActedOn(rowIds.split(",").map(Number)).then((res) => {
      if (live && res.ok) setHidden((prev) => new Set([...prev, ...res.value]));
    });
    return () => {
      live = false;
    };
  }, [isOwner, rowIds]);

  function refresh() {
    setRefreshing(new Set(ROW_NAMES));
    // One toast shows at a time, so a second failure repeats the first instead of hiding it.
    const failures: string[] = [];
    for (const name of ROW_NAMES) {
      void requestRefresh(name).then((outcome) => {
        if (outcome.ok) {
          setRefreshed((prev) => ({ ...prev, [name]: outcome.row }));
          router.refresh(); // drops pages the browser kept from before
        } else {
          const kept = rows[name] ? " Showing the previous set." : "";
          failures.push(`Couldn't refresh ${TITLES[name]}: ${outcome.reason}.${kept}`);
          toast(failures.join(" "));
        }
        setRefreshing((prev) => new Set([...prev].filter((n) => n !== name)));
      });
    }
  }

  async function undo(film: RecCard, action: CardAction, prior: PriorState) {
    const res = await undoRecommendationAction(film.tmdbId, prior);
    if (!res.ok) {
      toast(res.error);
      return;
    }
    if (isNothing(prior)) {
      unhide(film.tmdbId);
      setReveal({ tmdbId: film.tmdbId });
    }
    if (action === "save" && !prior.watchlistSince) notify({ type: "unsaved", tmdbId: film.tmdbId }, "Undone.");
    else if (action !== "save" && prior.watchlistSince) notify({ type: "saved", film }, "Undone.");
    else toast("Undone.");
  }

  // Most recommended films the Owner has seen were seen long ago, so the form starts with no date.
  const markWatched = (film: RecCard) => openMarkWatched(film, { seenBefore: true });

  async function act(film: RecCard, action: CardAction) {
    hide(film.tmdbId); // the card leaves the row at once
    const res = await actOnRecommendation(film.tmdbId, action);
    if (!res.ok) {
      unhide(film.tmdbId);
      toast(res.error);
      return;
    }
    const prior = res.value;
    const undoButton = { label: "Undo", run: () => undo(film, action, prior) };
    if (action === "save") {
      notify({ type: "saved", film }, `Saved ${film.title} to the Watchlist.`, undoButton);
      return;
    }
    const text =
      action === "snooze" ? `Not now: ${film.title} is snoozed for 90 days.` : `${film.title} won't be recommended again.`;
    if (prior.watchlistSince) notify({ type: "unsaved", tmdbId: film.tmdbId }, text, undoButton);
    else toast(text, undoButton);
  }

  return (
    <div className="space-y-12">
      {isOwner ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing.size > 0}
            className="rounded-full border border-rule px-4 py-2 text-sm text-foreground transition-colors hover:border-foreground disabled:opacity-50"
          >
            {refreshing.size > 0 ? "Refreshing…" : "Refresh"}
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="rounded-full px-3 py-2 text-sm text-muted transition-colors hover:text-foreground"
          >
            Dismissed
          </button>
          <span className="text-sm">Refresh picks a new set for each row.</span>
        </div>
      ) : null}

      <RecommendationRow
        id="for-you"
        title={TITLES["for-you"]}
        about="Films up to 2023, matched to my taste with MovieLens ratings."
        row={rows["for-you"]}
        hidden={hidden}
        reveal={reveal}
        loading={refreshing.has("for-you")}
        onAct={isOwner ? act : null}
        onWatched={markWatched}
        empty={
          isOwner
            ? "No picks yet. Refresh to get 12 films matched to the ones you've watched."
            : "New picks are on their way."
        }
      />

      <RecommendationRow
        id="new-releases"
        title={TITLES["new-releases"]}
        about="From 2024 on, like films I liked recently, via TMDB."
        row={rows["new-releases"]}
        hidden={hidden}
        reveal={reveal}
        loading={refreshing.has("new-releases")}
        onAct={isOwner ? act : null}
        onWatched={markWatched}
        empty={
          isOwner
            ? "No picks yet. Refresh to get 12 films from 2024 on, picked from films you liked."
            : "New picks are on their way."
        }
      />

      {isOwner && drawerOpen ? (
        <DismissedDrawer
          onClose={() => setDrawerOpen(false)}
          onEnded={(tmdbId) => {
            unhide(tmdbId);
            setReveal({ tmdbId });
          }}
        />
      ) : null}
    </div>
  );
}

function RecommendationRow({
  id,
  title,
  about,
  row,
  hidden,
  reveal,
  loading,
  onAct,
  onWatched,
  empty,
}: {
  id: string;
  title: string;
  about: string;
  row: RecRow | null;
  hidden: ReadonlySet<number>;
  reveal: { tmdbId: number } | null;
  loading: boolean;
  /** The Owner's card actions; null for Visitors. */
  onAct: ((film: RecCard, action: CardAction) => void) | null;
  /** Opens the Mark watched form; offered with the card actions. */
  onWatched: (film: RecCard) => void;
  empty: string;
}) {
  const shown = row?.items.filter((film) => !hidden.has(film.tmdbId)) ?? [];

  useEffect(() => {
    if (reveal) document.getElementById(`${id}-${reveal.tmdbId}`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [id, reveal]);
  return (
    <section aria-labelledby={`${id}-title`} aria-busy={loading}>
      <div className="mb-5">
        <h3 id={`${id}-title`} className="font-serif text-2xl text-foreground sm:text-3xl">
          {title}
        </h3>
        <p className="mt-1 text-sm">
          {about}
          {row ? (
            <>
              {" "}
              Refreshed <TimeAgo iso={row.createdAt} />.
            </>
          ) : null}
        </p>
      </div>

      {loading ? (
        <ul aria-label={`Loading ${title}`} className="-mx-1 flex gap-3 overflow-x-hidden px-1 pb-3">
          {Array.from({ length: ROW_SIZE }, (_, i) => (
            <li key={i} className={CARD}>
              <div className="aspect-[2/3] w-full animate-pulse rounded-lg bg-surface" />
              <div className="mt-2 h-4 w-3/4 animate-pulse rounded bg-surface" />
              <div className="mt-1.5 h-3 w-1/3 animate-pulse rounded bg-surface" />
            </li>
          ))}
        </ul>
      ) : shown.length > 0 ? (
        <ul className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-1 px-1 pb-3">
          {shown.map((film) => (
            <li key={film.tmdbId} id={`${id}-${film.tmdbId}`} className={CARD}>
              <RecommendationCard film={film} onAct={onAct} onWatched={onWatched} />
            </li>
          ))}
        </ul>
      ) : row && row.items.length > 0 ? (
        <p>You&rsquo;ve gone through every pick in this row. Refresh for a new set.</p>
      ) : (
        <p>{empty}</p>
      )}
    </section>
  );
}

function RecommendationCard({
  film,
  onAct,
  onWatched,
}: {
  film: RecCard;
  onAct: ((film: RecCard, action: CardAction) => void) | null;
  onWatched: (film: RecCard) => void;
}) {
  return (
    <>
      <Link
        href={`/film/${film.tmdbId}`}
        scroll={false}
        className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
      >
        <figure className="transition-opacity group-hover:opacity-85">
          <Poster title={film.title} year={film.year} posterPath={film.posterPath} />
          <figcaption className="mt-2 text-sm leading-snug">
            <span className="line-clamp-2 text-foreground">{film.title}</span>
            <span className="text-muted">{film.year ?? "—"}</span>
          </figcaption>
        </figure>
      </Link>
      {onAct ? (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <CardButton label={`Save ${film.title} to the Watchlist`} onClick={() => onAct(film, "save")} strong>
            Save
          </CardButton>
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
      ) : null}
    </>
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
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`${strong ? "text-foreground" : "text-muted"} underline-offset-4 hover:text-foreground hover:underline`}
    >
      {children}
    </button>
  );
}

/** The Owner's current Snoozes and Not interested Films, each of which can be ended. */
function DismissedDrawer({ onClose, onEnded }: { onClose: () => void; onEnded: (tmdbId: number) => void }) {
  const [films, setFilms] = useState<DismissedFilm[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    getDismissed().then((res) => {
      if (!live) return;
      if (res.ok) setFilms(res.value);
      else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, []);

  async function end(film: DismissedFilm) {
    setEnding(film.tmdbId);
    const res = await endDismissal(film.tmdbId);
    setEnding(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    setFilms((prev) => prev?.filter((f) => f.tmdbId !== film.tmdbId) ?? null);
    onEnded(film.tmdbId);
  }

  return (
    <OwnerDialog label="Dismissed films" onCancel={onClose}>
      <div className="p-5 sm:p-6">
        <div className="mb-5 flex items-baseline justify-between gap-4">
          <h2 className="font-serif text-2xl">Dismissed</h2>
          <button type="button" onClick={onClose} className="text-sm text-muted hover:text-foreground">
            Close
          </button>
        </div>
        <p className="mb-5 text-sm text-muted">
          Films you snoozed or aren&rsquo;t interested in stay out of the rows. Remove one to let it be recommended
          again.
        </p>
        {error ? (
          <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}
        {films === null && !error ? <p className="text-sm text-muted">Loading…</p> : null}
        {films?.length === 0 ? (
          <p className="text-sm text-muted">Nothing dismissed. Not now and Not interested on a card put films here.</p>
        ) : null}
        {films && films.length > 0 ? (
          <ul className="divide-y divide-rule">
            {films.map((film) => (
              <li key={film.tmdbId} className="flex items-center gap-3 py-3">
                <Thumb film={film} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">
                    {film.title}
                    {film.year ? <span className="text-muted"> ({film.year})</span> : null}
                  </span>
                  <span className="text-xs text-muted">
                    {film.kind === "never" ? "Not interested" : `Not now · until ${formatDay(film.until!)}`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => end(film)}
                  disabled={ending !== null}
                  aria-label={`Remove ${film.title} from Dismissed`}
                  className="shrink-0 rounded-full border border-rule px-3 py-1 text-xs text-muted hover:border-foreground hover:text-foreground disabled:opacity-50"
                >
                  {ending === film.tmdbId ? "Removing…" : "Remove"}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </OwnerDialog>
  );
}
