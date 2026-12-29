"""Build the film catalogue: the films Plot search can find, with their plots (spec §5.1).

    uv run --all-packages --all-extras python -m plot_search.build.catalogue

Reads Wikidata, English Wikipedia and the site's public Watched list. Nothing comes from TMDB except its film IDs, which
Wikidata lists. Writes `catalogue.jsonl` (one film a line) and `catalogue.json` (counts and settings). Answers are kept
in `cache.sqlite` for a few days, so a run that was stopped goes on where it left off.

With `--live` only films that the live index doesn't have are written, and only their articles are read. That includes
films left out before for lack of a plot, because an article often gets its plot once the film is out. For the films it
has, `languages.json` gets the current number of Wikipedia languages, which Wikidata's answers hold anyway.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from collections import Counter
from collections.abc import Callable
from contextlib import closing
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from plot_search.build import settings
from plot_search.build.fetch import Cache, Fetcher, new_client
from plot_search.build.rules import Candidate, Removed, plot_rule, reason_to_remove, title_of, without_duplicates
from plot_search.build.sources import Article, Wikidata, Wikipedia, watched_tmdb_ids
from plot_search.index import PLOTS_FILE

SITE = "https://movie-list-tawny-alpha.vercel.app"
CATALOGUE_FILE = "catalogue.jsonl"
SUMMARY_FILE = "catalogue.json"
LANGUAGES_FILE = "languages.json"
CACHE_FILE = "cache.sqlite"


@dataclass(frozen=True)
class Known:
    """The films an index already has."""

    tmdb_ids: frozenset[int] = frozenset()
    articles: frozenset[str] = frozenset()

    def __contains__(self, film: Candidate) -> bool:
        # By article too: a corrected TMDB ID on Wikidata must not add the same film a second time.
        return film.tmdb_id in self.tmdb_ids or film.article in self.articles


NOTHING_KNOWN = Known()


def known_films(index: Path) -> Known:
    with closing(sqlite3.connect(f"{(index / PLOTS_FILE).resolve().as_uri()}?mode=ro", uri=True)) as db:
        rows = db.execute("SELECT tmdb_id, article FROM films").fetchall()
    return Known(frozenset(row[0] for row in rows), frozenset(row[1] for row in rows))


@dataclass
class Selection:
    kept: list[Candidate]
    removed: Counter[Removed] = field(default_factory=Counter)
    removed_watched: list[tuple[str, Removed]] = field(default_factory=list)

    def drop(self, film: Candidate, reason: Removed, watched: frozenset[int]) -> None:
        self.removed[reason] += 1
        if film.tmdb_id in watched:
            self.removed_watched.append((film.article, reason))


def select(films: list[Candidate], watched: frozenset[int]) -> Selection:
    """Apply every rule that doesn't need the plot."""
    unique, duplicates = without_duplicates(films)
    selection = Selection(kept=[])
    if duplicates:
        selection.removed[Removed.DUPLICATE] = duplicates
    for film in unique:
        reason = reason_to_remove(film, watched)
        if reason:
            selection.drop(film, reason, watched)
        else:
            selection.kept.append(film)
    return selection


def add_plots(selection: Selection, articles: dict[str, Article], watched: frozenset[int]) -> list[dict]:
    """The catalogue's rows: the selected films whose article has a long enough plot."""
    rows = []
    for film in selection.kept:
        article = articles.get(film.article, Article(0, "", []))
        reason = plot_rule(article.plot)
        if reason:
            selection.drop(film, reason, watched)
            continue
        rows.append(
            {
                "tmdb_id": film.tmdb_id,
                "imdb_id": film.imdb_id,
                "title": title_of(film.article),
                "year": film.year,
                "genres": film.genres,
                "countries": film.countries,
                "languages": film.languages,
                "wikipedia_languages": film.wikipedia_languages,
                "article": film.article,
                "revision": article.revision,
                "categories": article.categories,
                "plot": article.plot,
            }
        )
    return rows


def summary(
    rows: list[dict],
    selection: Selection,
    films: list[Candidate],
    watched: frozenset[int],
    now: datetime,
    known: Known = NOTHING_KNOWN,
) -> dict:
    return {
        "built_at": now.isoformat(timespec="seconds"),
        "films": len(rows),
        "already_in_index": len(known.tmdb_ids),
        "found": len(films),
        "removed": {reason.value: selection.removed[reason] for reason in Removed},
        "watched": {
            "total": len(watched),
            "in_catalogue": len(watched & (known.tmdb_ids | {row["tmdb_id"] for row in rows})),
            "not_found": sorted(watched - known.tmdb_ids - {film.tmdb_id for film in films}),
            "removed": [f"{article}: {reason.value}" for article, reason in sorted(selection.removed_watched)],
        },
        "settings": {
            "min_wikipedia_languages": settings.MIN_WIKIPEDIA_LANGUAGES,
            "min_plot_words": settings.MIN_PLOT_WORDS,
            "excluded_countries": sorted(settings.EXCLUDED_COUNTRIES),
            "always_in": sorted(settings.ALWAYS_IN),
            "always_out": sorted(settings.ALWAYS_OUT),
        },
    }


def write(out: Path, rows: list[dict], report: dict, languages: dict[int, int] | None = None) -> None:
    """Replace the files only once they are complete, so a failed run never leaves half a catalogue."""
    out.mkdir(parents=True, exist_ok=True)
    lines = "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows)
    for name, text in (
        (CATALOGUE_FILE, lines),
        (SUMMARY_FILE, json.dumps(report, indent=2, ensure_ascii=False) + "\n"),
        (LANGUAGES_FILE, json.dumps(languages or {}) + "\n"),
    ):
        partial = out / f"{name}.part"
        partial.write_text(text, encoding="utf-8")
        partial.replace(out / name)


def build(
    wikidata: Wikidata,
    wikipedia: Wikipedia,
    watched: frozenset[int],
    log: Callable[[str], None] = print,
    now: datetime | None = None,
    known: Known = NOTHING_KNOWN,
) -> tuple[list[dict], dict, dict[int, int]]:
    """The rows of the films that aren't known yet, a report, and the known films' numbers of Wikipedia languages."""
    log("Finding films on Wikidata")
    found = wikidata.find_films() | wikidata.find_by_tmdb_id(watched | settings.ALWAYS_IN)
    films = wikidata.candidates(found)
    languages: dict[int, int] = {}
    for film in films:
        if film.tmdb_id in known.tmdb_ids:
            languages[film.tmdb_id] = max(film.wikipedia_languages, languages.get(film.tmdb_id, 0))
    new = [film for film in films if film not in known]
    if known.tmdb_ids:
        log(f"The index has {len(known.tmdb_ids):,} films, which stay. {len(new):,} others were found")
    selection = select(new, watched)
    log(f"{len(selection.kept):,} of {len(new):,} films pass the language and country rules. Reading their plots")
    rows = add_plots(selection, wikipedia.articles(film.article for film in selection.kept), watched)
    return rows, summary(rows, selection, films, watched, now or datetime.now(UTC), known), languages


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, default=Path("data/plot-search"), help="Directory to write to")
    parser.add_argument("--site", default=SITE, help="The site whose public Watched list is read")
    parser.add_argument("--max-age-days", type=float, default=3, help="Reuse answers up to this old; 0 reads all again")
    parser.add_argument(
        "--live", type=Path, metavar="FOLDER", help="the live index: collect only films it doesn't have"
    )
    args = parser.parse_args(argv)

    def log(message: str) -> None:
        print(f"{datetime.now():%H:%M:%S} {message}", flush=True)

    known = known_films(args.live) if args.live else NOTHING_KNOWN
    args.out.mkdir(parents=True, exist_ok=True)
    cache = Cache(args.out / CACHE_FILE, args.max_age_days * 86_400)
    try:
        with new_client() as client:
            watched = watched_tmdb_ids(Fetcher(client, 0.1, log), args.site)
            log(f"{len(watched):,} Watched films on the site")
            wikidata = Wikidata(Fetcher(client, 0.5, log), cache, log)
            wikipedia = Wikipedia(Fetcher(client, 1.0, log), cache, log)
            rows, report, languages = build(wikidata, wikipedia, watched, log, known=known)
    finally:
        cache.close()
    write(args.out, rows, report, languages)
    log(f"Wrote {len(rows):,} films to {args.out / CATALOGUE_FILE}")
    print(json.dumps({k: v for k, v in report.items() if k != "settings"}, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
