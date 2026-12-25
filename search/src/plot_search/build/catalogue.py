"""Build the film catalogue: the films Plot search can find, with their plots (spec §5.1).

    uv run --all-packages --all-extras python -m plot_search.build.catalogue

Reads Wikidata, English Wikipedia and the site's public Watched list. Nothing comes from TMDB except its film IDs, which
Wikidata lists. Writes `catalogue.jsonl` (one film a line) and `catalogue.json` (counts and settings). Answers are kept
in `cache.sqlite` for a few days, so a run that was stopped goes on where it left off.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from plot_search.build import settings
from plot_search.build.fetch import Cache, Fetcher, new_client
from plot_search.build.rules import Candidate, Removed, plot_rule, reason_to_remove, title_of, without_duplicates
from plot_search.build.sources import Article, Wikidata, Wikipedia, watched_tmdb_ids

SITE = "https://movie-list-tawny-alpha.vercel.app"
CATALOGUE_FILE = "catalogue.jsonl"
SUMMARY_FILE = "catalogue.json"
CACHE_FILE = "cache.sqlite"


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
    rows: list[dict], selection: Selection, films: list[Candidate], watched: frozenset[int], now: datetime
) -> dict:
    return {
        "built_at": now.isoformat(timespec="seconds"),
        "films": len(rows),
        "found": len(films),
        "removed": {reason.value: selection.removed[reason] for reason in Removed},
        "watched": {
            "total": len(watched),
            "in_catalogue": sum(row["tmdb_id"] in watched for row in rows),
            "not_found": sorted(watched - {film.tmdb_id for film in films}),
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


def write(out: Path, rows: list[dict], report: dict) -> None:
    """Replace both files only once they are complete, so a failed run never leaves half a catalogue."""
    out.mkdir(parents=True, exist_ok=True)
    lines = "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows)
    for name, text in (
        (CATALOGUE_FILE, lines),
        (SUMMARY_FILE, json.dumps(report, indent=2, ensure_ascii=False) + "\n"),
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
) -> tuple[list[dict], dict]:
    log("Finding films on Wikidata")
    found = wikidata.find_films() | wikidata.find_by_tmdb_id(watched | settings.ALWAYS_IN)
    films = wikidata.candidates(found)
    selection = select(films, watched)
    log(f"{len(selection.kept):,} of {len(films):,} films pass the language and country rules. Reading their plots")
    rows = add_plots(selection, wikipedia.articles(film.article for film in selection.kept), watched)
    return rows, summary(rows, selection, films, watched, now or datetime.now(UTC))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, default=Path("data/plot-search"), help="Directory to write to")
    parser.add_argument("--site", default=SITE, help="The site whose public Watched list is read")
    parser.add_argument("--max-age-days", type=float, default=3, help="Reuse answers up to this old; 0 reads all again")
    args = parser.parse_args(argv)

    def log(message: str) -> None:
        print(f"{datetime.now():%H:%M:%S} {message}", flush=True)

    cache = Cache(args.out / CACHE_FILE, args.max_age_days * 86_400)
    try:
        with new_client() as client:
            watched = watched_tmdb_ids(Fetcher(client, 0.1, log), args.site)
            log(f"{len(watched):,} Watched films on the site")
            wikidata = Wikidata(Fetcher(client, 0.5, log), cache, log)
            wikipedia = Wikipedia(Fetcher(client, 1.0, log), cache, log)
            rows, report = build(wikidata, wikipedia, watched, log)
    finally:
        cache.close()
    write(args.out, rows, report)
    log(f"Wrote {len(rows):,} films to {args.out / CATALOGUE_FILE}")
    print(json.dumps({k: v for k, v in report.items() if k != "settings"}, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
