"""Build the Plot index from the catalogue (spec §5.2).

    uv run --all-packages --all-extras python -m plot_search.build.index

Reads `catalogue.jsonl` and writes the four files of `plot_search.index` to `index/<model name>`. The embedding model
is downloaded once, to `models/`. Vectors are kept in `vectors.sqlite`, so only new or changed plots are embedded again.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
from collections import Counter
from collections.abc import Callable
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

import numpy as np

from plot_search.build import labels, models
from plot_search.build.catalogue import CATALOGUE_FILE
from plot_search.build.fetch import new_client
from plot_search.build.passages import split
from plot_search.embedding import Embedder
from plot_search.index import META_FILE, PLOTS_FILE, THEMES_FILE, VECTORS_FILE

# In tokens. With the title in front, a passage stays far below the model's limit of 512.
PASSAGE_TOKENS = 220
OVERLAP_TOKENS = 50
BATCH = 16
SAVE_EVERY = 64  # batches
VECTOR_CACHE_FILE = "vectors.sqlite"

TABLES = """
CREATE TABLE films (id INTEGER PRIMARY KEY, tmdb_id INTEGER UNIQUE NOT NULL, title TEXT NOT NULL, year INTEGER,
  article TEXT NOT NULL, revision INTEGER NOT NULL, wikipedia_languages INTEGER NOT NULL, genres TEXT NOT NULL,
  languages TEXT NOT NULL, themes TEXT NOT NULL, plot TEXT NOT NULL);
CREATE TABLE themes (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE passages (id INTEGER PRIMARY KEY, film INTEGER NOT NULL, start INTEGER NOT NULL, stop INTEGER NOT NULL);
CREATE VIRTUAL TABLE keywords USING fts5(plot, themes, content='', tokenize='porter unicode61');
"""


class VectorCache:
    """Vectors of passages seen before, by model and text."""

    def __init__(self, path: Path, model: models.EmbeddingModel) -> None:
        self._db = sqlite3.connect(path)
        self._db.execute(
            "CREATE TABLE IF NOT EXISTS vectors (key BLOB PRIMARY KEY, vector BLOB NOT NULL) WITHOUT ROWID"
        )
        self._model = model.sha256

    def key(self, text: str) -> bytes:
        return hashlib.sha256(f"{self._model}\n{text}".encode()).digest()

    def all(self) -> dict[bytes, np.ndarray]:
        return {key: np.frombuffer(vector, np.float32) for key, vector in self._db.execute("SELECT * FROM vectors")}

    def put(self, vectors: dict[bytes, np.ndarray]) -> None:
        rows = [(key, vector.astype(np.float32).tobytes()) for key, vector in vectors.items()]
        with self._db:
            self._db.executemany("INSERT OR REPLACE INTO vectors VALUES (?, ?)", rows)

    def close(self) -> None:
        self._db.close()


def passage_text(film: dict, start: int, stop: int) -> str:
    year = f" ({film['year']})" if film["year"] else ""
    return f"{film['title']}{year}. {film['plot'][start:stop]}"


def theme_text(theme: str) -> str:
    """The theme as a short phrase, which the model reads better than a bare label."""
    says_what = theme.split()[0] in ("about", "set", "with", "featuring", "depicting", "based")
    return f"Film {theme}" if says_what else f"{theme} film"


def embed(texts: list[str], embedder: Embedder, cache: VectorCache, log: Callable[[str], None]) -> np.ndarray:
    keys = [cache.key(text) for text in texts]
    known = cache.all()
    # Passages of similar length go together, so little time is lost on padding.
    missing = sorted((i for i, key in enumerate(keys) if key not in known), key=lambda i: len(texts[i]))
    log(f"  {len(texts) - len(missing):,} passages from earlier runs, {len(missing):,} to embed")
    new: dict[bytes, np.ndarray] = {}
    for done, at in enumerate(range(0, len(missing), BATCH), 1):
        batch = missing[at : at + BATCH]
        new |= zip((keys[i] for i in batch), embedder.passages([texts[i] for i in batch]), strict=True)
        if done % SAVE_EVERY == 0 or at + BATCH >= len(missing):
            cache.put(new)
            known |= new
            new = {}
            log(f"  embedded {at + len(batch):,} of {len(missing):,}")
    return np.stack([known[key] for key in keys])


def to_int8(vectors: np.ndarray) -> np.ndarray:
    """One scale for all of them, so comparing two passages gives the same order as before."""
    return np.round(vectors * (127 / np.abs(vectors).max())).astype(np.int8)


def write_plots(path: Path, films: list[dict], passages: list[tuple[int, int, int]], themes: list[str]) -> None:
    theme_ids = {theme: i for i, theme in enumerate(themes)}
    film_themes = [labels.themes(film["categories"]) for film in films]
    path.unlink(missing_ok=True)
    with closing(sqlite3.connect(path)) as db:
        db.executescript(TABLES)
        rows = [
            (
                *(film[k] for k in ("tmdb_id", "title", "year", "article", "revision", "wikipedia_languages")),
                json.dumps(labels.genres(film["genres"])),
                json.dumps(labels.languages(film["languages"])),
                json.dumps([theme_ids[theme] for theme in named]),
                film["plot"],
            )
            for film, named in zip(films, film_themes, strict=True)
        ]
        with db:
            db.executemany(
                "INSERT INTO films VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ((i, *r) for i, r in enumerate(rows))
            )
            db.executemany("INSERT INTO passages VALUES (?, ?, ?, ?)", ((i, *p) for i, p in enumerate(passages)))
            db.executemany("INSERT INTO themes VALUES (?, ?)", enumerate(themes))
            texts = (
                (i, f"{film['title']} {film['plot']}", "; ".join(named))
                for i, (film, named) in enumerate(zip(films, film_themes, strict=True))
            )
            db.executemany("INSERT INTO keywords (rowid, plot, themes) VALUES (?, ?, ?)", texts)
            db.execute("INSERT INTO keywords (keywords) VALUES ('optimize')")
        db.execute("VACUUM")


def describe(films: list[dict], passages: int, themes: int, model: models.EmbeddingModel, now: datetime) -> dict:
    genres = Counter(genre for film in films for genre in labels.genres(film["genres"]))
    languages = Counter(code for film in films for code in labels.languages(film["languages"]))
    decades = Counter(film["year"] // 10 * 10 for film in films if film["year"])
    return {
        # With the time, so a second build on one day is a version of its own.
        "version": f"{now:%Y-%m-%d-%H%M}-{model.name}",
        "built_at": now.isoformat(timespec="seconds"),
        "films": len(films),
        "passages": passages,
        "themes": themes,
        # What each filter offers, with how many films it leaves.
        "genres": dict(sorted(genres.items())),
        "languages": dict(languages.most_common()),
        "decades": dict(sorted(decades.items())),
        "settings": {
            "model": model.name,
            "model_commit": model.commit,
            "model_sha256": model.sha256,
            "passage_tokens": PASSAGE_TOKENS,
            "overlap_tokens": OVERLAP_TOKENS,
        },
    }


def build(
    films: list[dict],
    model: models.EmbeddingModel,
    embedder: Embedder,
    cache: VectorCache,
    out: Path,
    now: datetime,
    log: Callable[[str], None] = print,
) -> dict:
    passages = [
        (row, start, stop)
        for row, film in enumerate(films)
        for start, stop in split(film["plot"], embedder.count_tokens, PASSAGE_TOKENS, OVERLAP_TOKENS)
    ]
    log(f"{len(films):,} films in {len(passages):,} passages")
    vectors = embed([passage_text(films[row], start, stop) for row, start, stop in passages], embedder, cache, log)
    themes = sorted({theme for film in films for theme in labels.themes(film["categories"])})
    log(f"{len(themes):,} themes")
    theme_vectors = embed([theme_text(theme) for theme in themes], embedder, cache, log)
    out.mkdir(parents=True, exist_ok=True)
    meta = describe(films, len(passages), len(themes), model, now)
    # Without its description the folder can't be loaded, so a build that stops halfway isn't mistaken for an index.
    (out / META_FILE).unlink(missing_ok=True)
    np.save(out / VECTORS_FILE, to_int8(vectors))
    np.save(out / THEMES_FILE, to_int8(theme_vectors))
    write_plots(out / PLOTS_FILE, films, passages, themes)
    (out / META_FILE).write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return meta


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the Plot index from the catalogue.")
    parser.add_argument("--data", type=Path, default=Path("data/plot-search"), help="folder with the catalogue")
    parser.add_argument("--model", choices=models.MODELS, default=models.SMALL.name)
    parser.add_argument("--threads", type=int, default=0, help="CPU cores to use; 0 is all of them")
    args = parser.parse_args()

    def log(message: str) -> None:
        print(f"{datetime.now():%H:%M:%S} {message}", flush=True)

    model = models.MODELS[args.model]
    with (args.data / CATALOGUE_FILE).open(encoding="utf-8") as lines:
        films = [json.loads(line) for line in lines]
    with new_client() as client:
        embedder = Embedder(models.download(client, model, args.data / "models"), args.threads)
    out = args.data / "index" / model.name
    with closing(VectorCache(args.data / VECTOR_CACHE_FILE, model)) as cache:
        meta = build(films, model, embedder, cache, out, datetime.now(UTC), log)
    size = sum(file.stat().st_size for file in out.iterdir()) / 1e6
    log(f"Wrote {meta['version']} to {out}: {size:.0f} MB")


if __name__ == "__main__":
    main()
