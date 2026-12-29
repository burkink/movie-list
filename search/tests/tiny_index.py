"""A small Plot index with a stand-in for the embedding model, so tests download nothing."""

import re
import zlib
from datetime import UTC, datetime

import numpy as np
from plot_search import index as search_index
from plot_search.build import index as build_index
from plot_search.build.models import SMALL

FILLER = " ".join(f"Then day {n} passes quietly in the village." for n in range(60))


class WordEmbedder:
    """Texts are close when they share words. A token is a word."""

    def __init__(self):
        self.embedded = 0

    def passages(self, texts):
        self.embedded += len(texts)
        vectors = np.full((len(texts), 256), 1e-3, dtype=np.float32)
        for row, text in enumerate(texts):
            for word in re.findall(r"\w+", text.lower()):
                vectors[row, zlib.crc32(word.encode()) % 256] += 1
        return vectors / np.linalg.norm(vectors, axis=1, keepdims=True)

    def query(self, text):
        return self.passages([text])[0]

    def count_tokens(self, texts):
        return [len(text.split()) for text in texts]


def film(
    tmdb_id,
    title,
    year,
    plot,
    genres=("drama film",),
    languages=("en",),
    wikipedia_languages=10,
    categories=("Films set on Earth",),
):
    return {
        "tmdb_id": tmdb_id,
        "imdb_id": f"tt{tmdb_id:07}",
        "title": title,
        "year": year,
        "genres": list(genres),
        "countries": ["US"],
        "languages": list(languages),
        "wikipedia_languages": wikipedia_languages,
        "article": f"{title} ({year} film)",
        "revision": 1,
        "categories": list(categories),
        "plot": plot,
    }


FILMS = [
    film(1, "Heat", 1995, "Thieves plan a bank heist while a detective follows them.", ["heist film"]),
    film(
        2, "Heat", 1986, "A bodyguard in Las Vegas helps a friend.", categories=["Films about gambling", "1986 films"]
    ),
    film(
        3,
        "Long Story",
        1994,
        f"{FILLER} At last the lighthouse keeper drowns.",
        ["romantic comedy"],
        categories=["Films set in lighthouses"],
    ),
    film(4, "Bankraub", 1972, "Thieves plan a bank heist in Berlin.", ["heist film"], ["de"], 100),
    film(5, "No Year", None, "A gardener grows roses.", [], []),
]


def build(folder, embedder, films=FILMS, live=None, languages=None):
    """Build the index in `folder`. Vectors are kept there, so a second build reuses them."""
    cache = build_index.VectorCache(folder / "vectors.sqlite", SMALL)
    now = datetime(2026, 1, 1, tzinfo=UTC)
    build_index.build(
        films, SMALL, embedder, cache, folder / "index", now, lambda message: None, live, languages, [70, 80]
    )
    cache.close()
    return folder / "index"


def lower_boost(monkeypatch):
    """Among five films nothing stands out by as much as the real boost, so it would decide every search."""
    monkeypatch.setattr(search_index, "POPULARITY_BOOST", 1.5)
