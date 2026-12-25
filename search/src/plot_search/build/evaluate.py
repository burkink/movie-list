"""Score the Plot index on searches whose good answers are known (spec §9).

    uv run --all-packages --all-extras python -m plot_search.build.evaluate

`searches.json` has two sets. `test` holds the Owner's 16 searches and decides whether an index is good enough. `tuning`
is for choosing settings, so that the test score stays honest: don't change a setting because of a test search.

Each expected film is a list of Wikipedia articles. Finding any of them counts, for films that were made more than once.
Exits with an error when too few of the test films are among the candidates.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from dataclasses import dataclass
from importlib.resources import files
from pathlib import Path
from statistics import median

from plot_search.build import models
from plot_search.embedding import Embedder
from plot_search.index import CANDIDATES, PlotIndex

SEARCHES_FILE = "searches.json"
TEST, TUNING = "test", "tuning"
MIN_SHARE = 0.8
LOOK_THROUGH = 1000  # how far down to look for a missed film


@dataclass(frozen=True)
class Found:
    search: str
    film: str
    place: int | None  # 1 is the best match; None is below LOOK_THROUGH


@dataclass(frozen=True)
class Report:
    films: list[Found]
    seconds: float  # median per search

    def share(self, within: int = CANDIDATES) -> float:
        return sum(film.place is not None and film.place <= within for film in self.films) / len(self.films)

    @property
    def missed(self) -> list[Found]:
        return [film for film in self.films if film.place is None or film.place > CANDIDATES]


def load_searches() -> dict[str, list[dict]]:
    return json.loads(files(__package__).joinpath(SEARCHES_FILE).read_text(encoding="utf-8"))


def score(index: PlotIndex, searches: list[dict]) -> Report:
    found, seconds = [], []
    for search in searches:
        started = time.perf_counter()
        index.search(search["search"])
        seconds.append(time.perf_counter() - started)
        places = {match.article: i for i, match in enumerate(index.search(search["search"], n=LOOK_THROUGH), 1)}
        for articles in search["expected"]:
            place = min((places[article] for article in articles if article in places), default=None)
            found.append(Found(search["search"], articles[0], place))
    return Report(found, median(seconds))


def describe(name: str, report: Report) -> str:
    hits = len(report.films) - len(report.missed)
    lines = [
        f"{name}: {hits} of {len(report.films)} expected films among the {CANDIDATES} ({report.share():.0%}), "
        f"{report.share(15):.0%} among the first 15, {report.seconds * 1000:.0f} ms a search"
    ]
    for film in report.missed:
        place = f"place {film.place}" if film.place else f"below {LOOK_THROUGH}"
        lines.append(f"  missed: {film.film}, {place}: {film.search}")
    return "\n".join(lines)


def show(index: PlotIndex, search: str) -> str:
    lines = [f"\n{search}"]
    lines += [f"{i:3}. {match.title} ({match.year})" for i, match in enumerate(index.search(search), 1)]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Score the Plot index on the test searches.")
    parser.add_argument("--data", type=Path, default=Path("data/plot-search"), help="folder with the index")
    parser.add_argument("--model", choices=models.MODELS, default=models.SMALL.name)
    parser.add_argument("--show", action="append", default=[], metavar="SEARCH", help="also list what a search finds")
    args = parser.parse_args()

    # One thread, because the API has one CPU.
    embedder = Embedder(args.data / "models" / args.model, threads=1)
    index = PlotIndex(args.data / "index" / args.model, embedder)
    searches = load_searches()
    print(f"Index {index.version}, {index.meta['films']:,} films")
    print(describe("Tuning searches", score(index, searches[TUNING])))
    test = score(index, searches[TEST])
    print(describe("Test searches", test))
    for search in args.show:
        print(show(index, search))
    if test.share() < MIN_SHARE:
        sys.exit(f"The test searches need {MIN_SHARE:.0%}.")


if __name__ == "__main__":
    main()
