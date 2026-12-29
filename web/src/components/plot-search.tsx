"use client";

import Link from "next/link";
import { type FormEvent, type KeyboardEvent, type ReactNode, Suspense, use, useEffect, useId, useRef, useState } from "react";

import { type CardAction, getOwnerStates } from "@/app/actions/recommendations";
import { CardActions, useCardActions } from "@/components/card-actions";
import { Poster } from "@/components/film-card";
import { useOwnerTools, useWatchedChanges } from "@/components/owner-tools";
import type { OwnerState, PriorState } from "@/lib/dismissals";
import { readLines } from "@/lib/lines";
import {
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  descriptionLength,
  PLOT_DECADES,
  PLOT_GENRES,
  PLOT_LANGUAGES,
  type PlotMatch,
  type PlotSearchEvent,
  type PlotSearchInput,
  type PlotSearchProblem,
} from "@/lib/plot-search";
import type { RecCard } from "@/lib/recs-mutations";

/** A search that takes longer than this is probably waking the API up, which takes about 7 seconds. */
const SLOW_MS = 2_500;

const EMPTY: PlotSearchInput = { description: "", decade: null, genre: null, language: null, hiddenGems: false };

const NO_ANSWER: PlotSearchProblem = { reason: "failed", message: "the site didn't answer", waitSeconds: null };

/**
 * Sends the search and passes on each part of the answer as it arrives. Returns why there is none, or
 * null. Throws when the connection breaks halfway.
 */
async function requestSearch(
  input: PlotSearchInput,
  onEvent: (event: PlotSearchEvent) => void,
): Promise<PlotSearchProblem | null> {
  let body: ReadableStream<Uint8Array>;
  try {
    const res = await fetch("/api/plot-search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok || !res.body) return (await res.json()) as PlotSearchProblem;
    body = res.body;
  } catch {
    return NO_ANSWER;
  }
  let finished = false;
  for await (const line of readLines(body)) {
    const event = JSON.parse(line) as PlotSearchEvent;
    onEvent(event);
    finished = event.type === "done";
  }
  if (!finished) throw new Error("The answer stopped early.");
  return null;
}

/** The stored results of an example, or null if they can't be had. */
async function requestExample(description: string): Promise<PlotMatch[] | null> {
  try {
    const res = await fetch(`/api/plot-search/examples?${new URLSearchParams({ search: description })}`);
    return res.ok ? ((await res.json()) as PlotMatch[]) : null;
  } catch {
    return null;
  }
}

/** Seconds left of a wait, and the function that starts one. Counts on the browser's own clock. */
function useCountdown(): [number, (seconds: number) => void] {
  const [{ now, end }, setClock] = useState({ now: 0, end: 0 });
  useEffect(() => {
    if (end === 0) return;
    const timer = setInterval(() => {
      const time = Date.now(); // not a count of ticks: browsers slow timers down in hidden tabs
      setClock((clock) => ({ ...clock, now: time }));
      if (time >= end) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [end]);
  const start = (seconds: number) => {
    const time = Date.now();
    setClock({ now: time, end: time + seconds * 1000 });
  };
  return [Math.max(0, Math.ceil((end - now) / 1000)), start];
}

function reopeningTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: "long", hour: "2-digit", minute: "2-digit" });
}

/** The words under the field after a search that brought no new results. */
function explain(problem: PlotSearchProblem): string {
  switch (problem.reason) {
    case "too-soon":
      return "Someone searched less than a minute ago. The limit is one search a minute for all visitors together.";
    case "day-used-up":
      return `Today's searches are used up. Search reopens on ${reopeningTime(problem.reopensAt)}, your time.`;
    case "invalid":
      return problem.message;
    case "failed":
      return `Couldn't search: ${problem.message}. Your description is still here, so you can try again.`;
  }
}

/** What Undo put a Film back to. A Snooze that has ended since no longer counts. */
function stateFrom({ watchlistSince, dismissal }: PriorState): OwnerState | null {
  if (watchlistSince) return "saved";
  return dismissal && (!dismissal.until || Date.parse(dismissal.until) > Date.now()) ? "dismissed" : null;
}

/**
 * What the Owner has done with each result: read from the server when all results are in and when the
 * page is shown again, then kept up to date with what they do here. Visitors only see "watched",
 * which comes with the results.
 */
function useOwnerStates(matches: PlotMatch[] | undefined) {
  const { isOwner } = useOwnerTools();
  const [states, setStates] = useState<ReadonlyMap<number, OwnerState | null>>(new Map());
  const set = (tmdbId: number, state: OwnerState | null) => setStates((prev) => new Map(prev).set(tmdbId, state));

  useEffect(() => {
    if (!isOwner || !matches?.length) return;
    let live = true;
    getOwnerStates(matches.map((film) => film.tmdbId)).then((res) => {
      if (!live || !res.ok) return;
      setStates((prev) => new Map([...prev, ...matches.map((film) => [film.tmdbId, res.value[film.tmdbId] ?? null] as const)]));
    });
    return () => {
      live = false;
    };
  }, [isOwner, matches]);

  useWatchedChanges((change) => {
    if (change.type === "added") set(change.tmdbId, "watched");
    else if (change.type === "saved") set(change.film.tmdbId, "saved");
    else if (change.type === "removed") set(change.tmdbId, null);
    // Dismissing a saved film also takes it off the Watchlist, and it stays dismissed.
    else if (change.type === "unsaved" && states.get(change.tmdbId) === "saved") set(change.tmdbId, null);
  });

  const stateOf = (film: PlotMatch): OwnerState | null => {
    const known = isOwner ? states.get(film.tmdbId) : undefined;
    return known === undefined ? (film.watched ? "watched" : null) : known;
  };
  return { isOwner, stateOf, set };
}

type SearchResults = {
  description: string;
  matches: PlotMatch[];
  /** Matches still on their way. */
  coming: number;
};

/**
 * The Plot search form and its results. What was typed stays in this component and in one POST.
 * `examples` are searches with stored results, which open without using up a search. `note` says where a search goes: that depends on the country, which only the server knows.
 */
export function PlotSearch({ examples, note }: { examples: Promise<string[]>; note: ReactNode }) {
  const [input, setInput] = useState(EMPTY);
  // "finding" until the site knows which films fit, then "reading" while matches arrive. "opening" is for examples.
  const [phase, setPhase] = useState<"idle" | "finding" | "reading" | "opening">("idle");
  const [slow, setSlow] = useState(false);
  /** What to say about the last search, if anything. */
  const [remark, setRemark] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [hideWatched, setHideWatched] = useState(false);
  const busy = phase !== "idle";
  const searching = busy && phase !== "opening";
  const owner = useOwnerStates(busy ? undefined : results?.matches);
  const [wait, startWait] = useCountdown();
  const hintId = useId();
  const form = useRef<HTMLFormElement>(null);
  const resultsSection = useRef<HTMLElement>(null);
  const showResults = useRef(false);

  // New results start below the form, on phones below the screen. Coming back to this page runs
  // effects again, and that must not move it.
  useEffect(() => {
    if (!showResults.current) return;
    showResults.current = false;
    resultsSection.current?.scrollIntoView({ block: "start" });
  }, [results]);

  useEffect(() => {
    if (phase !== "finding") return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [phase]);

  const length = descriptionLength(input.description);
  const usable = length >= DESCRIPTION_MIN && length <= DESCRIPTION_MAX;
  const set = <K extends keyof PlotSearchInput>(key: K, value: PlotSearchInput[K]) =>
    setInput((prev) => ({ ...prev, [key]: value }));

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!usable || busy || wait > 0) return;
    setPhase("finding");
    setRemark(null);
    let found = 0;

    function onEvent(event: PlotSearchEvent) {
      switch (event.type) {
        case "start":
          showResults.current = true;
          setResults({ description: input.description.trim(), matches: [], coming: event.expected });
          setPhase("reading");
          if (event.waitSeconds !== null) startWait(event.waitSeconds);
          break;
        case "match":
          found += 1;
          setResults((prev) => prev && { ...prev, matches: [...prev.matches, event.match], coming: prev.coming - 1 });
          break;
        case "done":
          if (event.incomplete) setRemark("TMDB didn't answer for some films, so a few matches are missing.");
      }
    }

    try {
      const problem = await requestSearch(input, onEvent);
      if (problem) {
        setRemark(explain(problem));
        if ("waitSeconds" in problem && problem.waitSeconds !== null) startWait(problem.waitSeconds);
      }
    } catch {
      setRemark(found > 0 ? "The connection broke, so some matches are missing." : explain(NO_ANSWER));
      setResults((prev) => (found > 0 && prev ? { ...prev, coming: 0 } : null));
    }
    setPhase("idle");
  }

  async function openExample(description: string) {
    if (busy) return;
    setPhase("opening");
    setRemark(null);
    const matches = await requestExample(description);
    if (matches) {
      showResults.current = true;
      setResults({ description, matches, coming: 0 });
    } else setRemark("Couldn't open this example. Please try again.");
    setPhase("idle");
  }

  function onKeyDown(event: KeyboardEvent) {
    // Enter searches and Shift-Enter starts a new line. Enter that picks a word in an input method does neither.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    form.current?.requestSubmit();
  }

  const message = {
    finding: slow ? "The search service is waking up. This takes about 10 seconds." : "Searching…",
    reading: "Reading the plots…",
    opening: "Opening the example…",
    idle: remark,
  }[phase];

  return (
    <>
      {/* The fields have no names, so a submit before the page is ready can't put them in the address. */}
      <form ref={form} onSubmit={search} className="max-w-3xl">
        <label htmlFor={`${hintId}-text`} className="sr-only">
          Describe the plot
        </label>
        <textarea
          id={`${hintId}-text`}
          value={input.description}
          onChange={(event) => set("description", event.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
          placeholder="A weatherman wakes up on the same day, again and again"
          aria-describedby={hintId}
          aria-invalid={length > DESCRIPTION_MAX || undefined}
          enterKeyHint="search"
          autoComplete="off"
          className="block w-full resize-y rounded-xl border border-rule bg-surface px-4 py-3 text-lg text-foreground placeholder:text-muted"
        />
        <div className="mt-2 flex items-start justify-between gap-4 text-sm text-muted">
          <p id={hintId} className="min-h-10">{note}</p>
          <p className={`shrink-0 tabular-nums ${length > DESCRIPTION_MAX ? "text-foreground" : ""}`}>
            <span className="sr-only">Characters used: </span>
            {length}/{DESCRIPTION_MAX}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Select label="Decade" value={input.decade ?? ""} onChange={(v) => set("decade", v ? Number(v) : null)}>
            {PLOT_DECADES.map((decade) => (
              <option key={decade} value={decade}>
                {decade}s
              </option>
            ))}
          </Select>
          <Select label="Genre" value={input.genre ?? ""} onChange={(v) => set("genre", v || null)}>
            {PLOT_GENRES.map((genre) => (
              <option key={genre}>{genre}</option>
            ))}
          </Select>
          <Select label="Language" value={input.language ?? ""} onChange={(v) => set("language", v || null)}>
            {Object.entries(PLOT_LANGUAGES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <label className="flex items-center gap-2.5 text-sm text-foreground">
            <input
              type="checkbox"
              checked={input.hiddenGems}
              onChange={(event) => set("hiddenGems", event.target.checked)}
              className="h-4 w-4 accent-foreground"
            />
            <span>
              Hidden gems <span className="text-muted">· don&rsquo;t favour well-known films</span>
            </span>
          </label>
          <button
            type="submit"
            disabled={!usable || busy || wait > 0}
            className="rounded-full bg-foreground px-6 py-2.5 text-sm text-background tabular-nums transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            {searching ? "Searching…" : wait > 0 ? `Search again in ${wait} s` : "Search"}
          </button>
        </div>

        <Suspense>
          <Examples ready={examples} disabled={busy} onOpen={openExample} />
        </Suspense>
      </form>

      <p role="status" className="mt-4 min-h-6 max-w-3xl text-foreground">
        {message}
        {!busy && !remark && results ? <span className="sr-only">{results.matches.length} films found.</span> : null}
      </p>

      {phase === "finding" ? (
        <Placeholders count={5} className="mt-6 max-w-3xl divide-y divide-rule" />
      ) : results ? (
        <section ref={resultsSection} aria-labelledby={`${hintId}-results`} className="scroll-mt-28 pt-4 sm:scroll-mt-16">
          <Results
            headingId={`${hintId}-results`}
            {...results}
            owner={owner}
            hideWatched={hideWatched}
            onHideWatched={setHideWatched}
          />
        </section>
      ) : null}
    </>
  );
}

/** Nothing until at least one example is ready. */
function Examples({
  ready,
  disabled,
  onOpen,
}: {
  ready: Promise<string[]>;
  disabled: boolean;
  onOpen: (description: string) => void;
}) {
  const examples = use(ready);
  const headingId = useId();
  if (examples.length === 0) return null;
  return (
    <div role="group" aria-labelledby={headingId} className="mt-8">
      <p id={headingId} className="text-sm text-muted">
        Or open an example. These don&rsquo;t use up a search.
      </p>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {examples.map((example) => (
          <li key={example}>
            <button
              type="button"
              onClick={() => onOpen(example)}
              disabled={disabled}
              className="rounded-2xl border border-rule px-3.5 py-1.5 text-left text-sm text-foreground transition-colors hover:border-foreground disabled:opacity-50"
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Results({
  headingId,
  description,
  matches,
  coming,
  owner: { isOwner, stateOf, set },
  hideWatched,
  onHideWatched,
}: {
  headingId: string;
  description: string;
  matches: PlotMatch[];
  coming: number;
  owner: ReturnType<typeof useOwnerStates>;
  hideWatched: boolean;
  onHideWatched: (hide: boolean) => void;
}) {
  const { openMarkWatched } = useOwnerTools();
  const act = useCardActions({
    apply: ({ tmdbId }, action) => {
      const before = matches.find((film) => film.tmdbId === tmdbId);
      const state = before ? stateOf(before) : null;
      set(tmdbId, action === "save" ? "saved" : "dismissed");
      return () => set(tmdbId, state);
    },
    restore: (film, prior) => set(film.tmdbId, stateFrom(prior)),
  });

  const kept = matches.filter((film) => stateOf(film) !== "dismissed");
  const shown = isOwner && hideWatched ? kept.filter((film) => stateOf(film) !== "watched") : kept;
  const count = shown.length === 0 ? "No films" : shown.length === 1 ? "1 film" : `${shown.length} films`;
  const explained = matches.some((film) => film.reason);

  return (
    <>
      <h2 id={headingId} className="max-w-3xl font-serif text-2xl break-words text-foreground sm:text-3xl">
        {coming > 0 ? "Films" : count} for <em className="text-muted">“{description}”</em>
      </h2>
      {explained ? (
        <p className="mt-3 text-sm text-muted">Google&rsquo;s Gemini chose these and wrote the reasons, so they can be wrong.</p>
      ) : null}
      {isOwner && kept.some((film) => stateOf(film) === "watched") ? (
        <label className="mt-4 flex w-fit items-center gap-2.5 text-sm text-foreground">
          <input
            type="checkbox"
            checked={hideWatched}
            onChange={(event) => onHideWatched(event.target.checked)}
            className="h-4 w-4 accent-foreground"
          />
          Hide watched
        </label>
      ) : null}
      {shown.length === 0 && coming === 0 ? (
        <p className="mt-3 text-muted">
          {matches.length === 0
            ? "Try fewer filters or other words."
            : kept.length > 0
              ? "You've watched every film this search found."
              : "You've gone through every film this search found."}
        </p>
      ) : (
        <ol className="mt-8 max-w-3xl divide-y divide-rule">
          {shown.map((film) => (
            <Match
              key={film.tmdbId}
              film={film}
              state={stateOf(film)}
              onAct={isOwner ? act : null}
              // Most films found this way were seen long ago, so the form starts with no date.
              onWatched={(card) => openMarkWatched(card, { seenBefore: true })}
            />
          ))}
          <Placeholders count={coming} />
        </ol>
      )}
    </>
  );
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="min-w-0 text-sm text-muted">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 block w-full rounded-lg border border-rule bg-surface px-3 py-2 text-base text-foreground"
      >
        <option value="">Any</option>
        {children}
      </select>
    </label>
  );
}

const ROW = "grid grid-cols-[5.5rem_1fr] gap-4 py-6 sm:grid-cols-[7rem_1fr] sm:gap-6";

function Match({
  film,
  state,
  onAct,
  onWatched,
}: {
  film: PlotMatch;
  state: OwnerState | null;
  /** The Owner's actions; null for Visitors. */
  onAct: ((film: RecCard, action: CardAction) => void) | null;
  onWatched: (film: RecCard) => void;
}) {
  const [open, setOpen] = useState(false);
  const href = `/film/${film.tmdbId}`;
  return (
    <li className={ROW}>
      {/* The title is the link for keyboards and screen readers; the poster repeats it for the mouse. */}
      <Link href={href} scroll={false} tabIndex={-1} aria-hidden className="transition-opacity hover:opacity-85">
        <Poster title={film.title} year={film.year} posterPath={film.posterPath} />
      </Link>
      <div className="min-w-0">
        <h3 className="font-serif text-xl leading-tight text-foreground sm:text-2xl">
          <Link href={href} scroll={false} className="underline-offset-4 hover:underline">
            {film.title}
          </Link>
        </h3>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          {film.year ?? "—"}
          {state === "watched" || state === "saved" ? (
            <span className="rounded-full border border-rule px-2 py-0.5 text-xs text-foreground">
              {state === "watched" ? "Watched" : "Saved"}
            </span>
          ) : null}
        </p>
        {film.reason ? (
          <p className="mt-3 leading-relaxed break-words text-foreground">{film.reason}</p>
        ) : (
          <blockquote className={`mt-3 text-sm leading-relaxed text-foreground ${open ? "" : "line-clamp-4"}`}>
            {film.passage}
          </blockquote>
        )}
        <p className="mt-2 flex flex-wrap items-baseline gap-x-4 text-sm text-muted">
          {film.reason ? null : (
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-label={`${open ? "Show less" : "Show more"} of the plot of ${film.title}`}
              className="min-h-6 underline underline-offset-4 hover:text-foreground"
            >
              {open ? "Show less" : "Show more"}
            </button>
          )}
          <a
            href={film.articleUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`${film.title} on Wikipedia`}
            className="underline underline-offset-4 hover:text-foreground"
          >
            Wikipedia
          </a>
        </p>
        {onAct && state !== "watched" ? (
          <CardActions
            film={film}
            saved={state === "saved"}
            onAct={onAct}
            onWatched={onWatched}
            className="mt-3 gap-y-1 text-sm"
          />
        ) : null}
      </div>
    </li>
  );
}

/** Grey rows for matches on their way: rows of the results list, or a list of their own. */
function Placeholders({ count, className }: { count: number; className?: string }) {
  const rows = Array.from({ length: count }, (_, i) => (
    <li key={i} aria-hidden className={ROW}>
      <div className="aspect-[2/3] w-full animate-pulse rounded-lg bg-surface" />
      <div>
        <div className="h-6 w-1/2 animate-pulse rounded bg-surface" />
        <div className="mt-2 h-4 w-16 animate-pulse rounded bg-surface" />
        <div className="mt-4 h-4 w-full animate-pulse rounded bg-surface" />
        <div className="mt-2 h-4 w-full animate-pulse rounded bg-surface" />
        <div className="mt-2 h-4 w-2/3 animate-pulse rounded bg-surface" />
      </div>
    </li>
  ));
  return className ? (
    <ul aria-hidden className={className}>
      {rows}
    </ul>
  ) : (
    rows
  );
}
