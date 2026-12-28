"""Search the Plot index: the films, plots and vectors a Plot search runs against (spec §6, step 3).

The API imports this module, so it needs numpy, onnxruntime and tokenizers only. The index is four files written by
`plot_search.build.index`:

- `plots.sqlite`: the films with their plots and themes, where each passage starts and ends, and a keyword index
- `vectors.npy`: int8, one row per passage, in the order of the `passages` table
- `themes.npy`: int8, one row per theme, such as "about time loops", in the order of the `themes` table
- `index.json`: `version`, the embedding model, the film count, the filters' values and the other settings
"""

from __future__ import annotations

import json
import re
import sqlite3
from collections import defaultdict
from collections.abc import Collection
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote

import numpy as np

from plot_search.embedding import Embedder

PLOTS_FILE = "plots.sqlite"
VECTORS_FILE = "vectors.npy"
THEMES_FILE = "themes.npy"
META_FILE = "index.json"

CANDIDATES = 30
# A film's score is how much the meaning of its best passage stands out from all films, plus these three. All are in
# standard deviations. They were chosen on the tuning searches, where nearby values do about equally well. The films
# expected there are all famous, so they always favour a stronger boost: don't raise it for their sake.
THEME_WEIGHT = 1.0
KEYWORD_WEIGHT = 0.5
POPULARITY_BOOST = 4.0  # for the most popular films, less for the others
THEMES_COUNTED = 3  # a film's themes score is the average of its best few
THEME_WORD_WEIGHT = 3.0  # a word found in a film's themes counts this many times one found in its plot
# Wikipedia languages at which the boost starts and is full. It grows with the logarithm in between.
POPULARITY_RANGE = (10, 100)
VECTORS_AT_ONCE = 8192

# Words that say nothing about a plot. Without this, "a film about the sea" would mostly look for "a", "the" and "film".
STOP_WORDS = frozenset(
    "a about after an and are as at be but by can do does film for from had has have he her him his i in into is it its "
    "movie no not of on or out over she so some story t s that the their them then there they this to up was were what "
    "when where which while who whose will with".split()
)


@dataclass(frozen=True)
class Filters:
    decade: int | None = None  # its first year, such as 1990
    genre: str | None = None  # one of the index's genres
    language: str | None = None  # ISO 639-1 code


@dataclass(frozen=True)
class Match:
    tmdb_id: int
    title: str
    year: int | None
    article: str  # English Wikipedia title
    plot: str
    passage: str  # the part of the plot closest to the search
    score: float

    @property
    def article_url(self) -> str:
        return "https://en.wikipedia.org/wiki/" + quote(self.article.replace(" ", "_"), safe="/:,()!'")


class PlotIndex:
    """Safe to share between threads: nothing changes after loading, and each search opens its own database."""

    def __init__(self, directory: str | Path, embedder: Embedder) -> None:
        directory = Path(directory)
        self.meta = json.loads((directory / META_FILE).read_text(encoding="utf-8"))
        self._embedder = embedder
        self._database = f"{(directory / PLOTS_FILE).resolve().as_uri()}?mode=ro&immutable=1"
        self._vectors = np.load(directory / VECTORS_FILE)
        self._theme_vectors = np.load(directory / THEMES_FILE).astype(np.float32)
        with closing(self._connect()) as db:
            films = db.execute(
                "SELECT tmdb_id, year, wikipedia_languages, genres, languages, themes FROM films ORDER BY id"
            )
            rows = films.fetchall()
            passage_films = np.array([film for (film,) in db.execute("SELECT film FROM passages ORDER BY id")])
        self._tmdb_ids = np.array([row[0] for row in rows], dtype=np.int64)
        self._decades = np.array([(row[1] or 0) // 10 * 10 for row in rows])
        self._boost = POPULARITY_BOOST * _popularity(np.array([row[2] for row in rows]))
        self._by_genre = _rows_by_value(row[3] for row in rows)
        self._by_language = _rows_by_value(row[4] for row in rows)
        self._themes = _table([json.loads(row[5]) for row in rows], empty=len(self._theme_vectors))
        # Passages are stored film by film, so a film's are the ones from its first up to the next film's first.
        self._first_passages = np.flatnonzero(np.diff(passage_films, prepend=-1))
        if len(self._vectors) != len(passage_films) or len(self._first_passages) != len(rows):
            raise ValueError("The vectors, passages and films of the Plot index don't line up.")

    @property
    def version(self) -> str:
        return str(self.meta["version"])

    def search(
        self,
        description: str,
        filters: Filters = Filters(),
        exclude_tmdb_ids: Collection[int] = (),
        hidden_gems: bool = False,
        n: int = CANDIDATES,
    ) -> list[Match]:
        """The `n` films whose plots fit best, best first. `hidden_gems` turns the popularity boost off."""
        allowed = self._allowed(filters, exclude_tmdb_ids)
        if not allowed.any():
            return []
        query = self._embedder.query(description)
        similarity = self._similarity(query)
        with closing(self._connect()) as db:
            # Measured against all films, not just the allowed ones, so a filter never changes the order.
            score = _standard(np.maximum.reduceat(similarity, self._first_passages))
            score += THEME_WEIGHT * _standard(self._theme_score(query))
            score += KEYWORD_WEIGHT * _standard(self._keyword_score(db, description))
            if not hidden_gems:
                score += self._boost
            films = np.flatnonzero(allowed)
            films = films[np.argsort(-score[films], kind="stable")][:n]
            return [self._match(db, int(film), similarity, float(score[film])) for film in films]

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self._database, uri=True)

    def _allowed(self, filters: Filters, exclude_tmdb_ids: Collection[int]) -> np.ndarray:
        allowed = np.ones(len(self._tmdb_ids), dtype=bool)
        if filters.decade is not None:
            allowed &= self._decades == filters.decade
        for rows_by_value, value in ((self._by_genre, filters.genre), (self._by_language, filters.language)):
            if value is not None:
                chosen = np.zeros_like(allowed)
                chosen[rows_by_value.get(value, [])] = True
                allowed &= chosen
        if exclude_tmdb_ids:
            allowed &= ~np.isin(self._tmdb_ids, np.fromiter(exclude_tmdb_ids, dtype=np.int64))
        return allowed

    def _similarity(self, query: np.ndarray) -> np.ndarray:
        """How close each passage is to the search. Only the order matters, so the int8 scale is left in."""
        # In parts, because numpy multiplies floats much faster than bytes and a full float copy takes 4 times the memory.
        parts = range(0, len(self._vectors), VECTORS_AT_ONCE)
        return np.concatenate([self._vectors[i : i + VECTORS_AT_ONCE].astype(np.float32) @ query for i in parts])

    def _theme_score(self, query: np.ndarray) -> np.ndarray:
        """How close each film's best themes are to the search. A film without themes gets the average of all themes."""
        similarity = self._theme_vectors @ query
        best = np.append(similarity, -np.inf)[self._themes]
        best = -np.sort(-best, axis=1)[:, :THEMES_COUNTED]
        known = np.isfinite(best)
        total = np.where(known, best, 0).sum(axis=1)
        return np.where(known.any(axis=1), total / np.maximum(known.sum(axis=1), 1), similarity.mean())

    def _keyword_score(self, db: sqlite3.Connection, description: str) -> np.ndarray:
        """BM25 of each film's plot and themes for the description's words. 0 where none is found."""
        score = np.zeros(len(self._tmdb_ids))
        words = [word for word in re.findall(r"\w+", description.lower()) if word not in STOP_WORDS]
        if words:
            query = " OR ".join(f'"{word}"' for word in words)
            found = db.execute(
                "SELECT rowid, -bm25(keywords, 1.0, ?) FROM keywords WHERE keywords MATCH ?", (THEME_WORD_WEIGHT, query)
            )
            for film, value in found:
                score[film] = value
        return score

    def _match(self, db: sqlite3.Connection, film: int, similarity: np.ndarray, score: float) -> Match:
        title, year, article, plot = db.execute(
            "SELECT title, year, article, plot FROM films WHERE id = ?", (film,)
        ).fetchone()
        first = self._first_passages[film]
        end = self._first_passages[film + 1] if film + 1 < len(self._first_passages) else len(similarity)
        best = int(first + np.argmax(similarity[first:end]))
        start, stop = db.execute("SELECT start, stop FROM passages WHERE id = ?", (best,)).fetchone()
        return Match(int(self._tmdb_ids[film]), title, year, article, plot, plot[start:stop], score)


def _popularity(wikipedia_languages: np.ndarray) -> np.ndarray:
    """0 at the low end of the range or below, 1 at the high end or above."""
    low, high = POPULARITY_RANGE
    return np.log(np.clip(wikipedia_languages, low, high) / low) / np.log(high / low)


def _standard(score: np.ndarray) -> np.ndarray:
    """In standard deviations from the mean. All zeros when every film scores the same."""
    spread = score.std()
    return (score - score.mean()) / spread if spread > 0 else np.zeros(len(score))


def _table(lists: list[list[int]], empty: int) -> np.ndarray:
    """The lists as rows of one array, filled up with `empty`."""
    table = np.full((len(lists), max(map(len, lists), default=0)), empty)
    for row, values in enumerate(lists):
        table[row, : len(values)] = values
    return table


def _rows_by_value(lists) -> dict[str, list[int]]:
    rows = defaultdict(list)
    for row, values in enumerate(lists):
        for value in json.loads(values):
            rows[value].append(row)
    return dict(rows)
