"""Train ALS on MovieLens and export the files the API scores with.

Needs the `train` extra (`implicit`, `polars`, `scipy`). Only the MovieLens files are read: no TMDB content is
used to train, validate or tune the model (spec §15, ticket 10).

    uv run python -m movie_recs.training --movielens data/movielens --out models/ml-32m

Training is skipped when the output was already built from the same MovieLens files and hyperparameters;
pass `--force` to train anyway.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import subprocess
import sys
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import polars as pl
import scipy.sparse as sparse
from implicit.cpu.als import AlternatingLeastSquares

from movie_recs.scoring import ITEM_FACTORS_FILE, ITEMS_FILE, META_FILE, format_imdb_id

RATINGS_FILE = "ratings.csv"
LINKS_FILE = "links.csv"


@dataclass(frozen=True)
class Hyperparameters:
    factors: int = 64
    regularization: float = 0.05
    iterations: int = 15
    random_state: int = 42


@dataclass(frozen=True)
class MovieLens:
    ratings: pl.DataFrame  # userId, movieId, rating, timestamp
    links: pl.DataFrame  # movieId, imdbId, tmdbId (tmdbId may be null)


def load_movielens(directory: str | Path) -> MovieLens:
    directory = Path(directory)
    ratings_path = directory / RATINGS_FILE
    links_path = directory / LINKS_FILE
    if not ratings_path.exists() or not links_path.exists():
        raise FileNotFoundError(f"MovieLens ratings.csv and links.csv not found in {directory}")
    ratings = pl.read_csv(
        ratings_path,
        schema={"userId": pl.Int32, "movieId": pl.Int32, "rating": pl.Float32, "timestamp": pl.Int64},
    )
    links = pl.read_csv(links_path, schema={"movieId": pl.Int32, "imdbId": pl.Int64, "tmdbId": pl.Int64})
    return MovieLens(ratings=ratings, links=links)


@dataclass(frozen=True)
class RatingMatrix:
    matrix: sparse.csr_matrix  # (users, items), confidence = rating
    movie_ids: np.ndarray  # MovieLens movieId of each item column


def build_matrix(ratings: pl.DataFrame) -> RatingMatrix:
    """User × item confidence matrix over every MovieLens user, with the raw rating as confidence."""
    unique_users, user_idx = np.unique(ratings["userId"].to_numpy(), return_inverse=True)
    unique_movies, movie_idx = np.unique(ratings["movieId"].to_numpy(), return_inverse=True)
    matrix = sparse.csr_matrix(
        (ratings["rating"].to_numpy().astype(np.float32), (user_idx, movie_idx)),
        shape=(len(unique_users), len(unique_movies)),
    )
    return RatingMatrix(matrix=matrix, movie_ids=unique_movies)


def train_als(matrix: sparse.csr_matrix, params: Hyperparameters) -> AlternatingLeastSquares:
    model = AlternatingLeastSquares(
        factors=params.factors,
        regularization=params.regularization,
        iterations=params.iterations,
        random_state=params.random_state,
    )
    model.fit(matrix, show_progress=False)
    return model


def item_rows(movie_ids: np.ndarray, links: pl.DataFrame) -> list[tuple[int, str, int | None]]:
    """(movielens_id, imdb_id, tmdb_id) for each item column, in column order."""
    by_movie = {row[0]: (row[1], row[2]) for row in links.iter_rows()}
    rows = []
    for movie_id in movie_ids.tolist():
        imdb, tmdb = by_movie.get(movie_id, (None, None))
        rows.append((movie_id, format_imdb_id(imdb) if imdb else "", tmdb if tmdb else None))
    return rows


def fingerprint(directory: str | Path) -> dict[str, str]:
    """Identify the MovieLens files: the md5 from checksums.txt when there is one, otherwise the size."""
    directory = Path(directory)
    sums: dict[str, str] = {}
    checksums = directory / "checksums.txt"
    if checksums.exists():
        for line in checksums.read_text().splitlines():
            parts = line.split()
            if len(parts) == 2:
                sums[parts[1]] = parts[0]
    return {name: sums.get(name) or f"size:{(directory / name).stat().st_size}" for name in (RATINGS_FILE, LINKS_FILE)}


def is_current(out_dir: str | Path, source: dict[str, str], params: Hyperparameters) -> bool:
    out_dir = Path(out_dir)
    meta_path = out_dir / META_FILE
    if not all((out_dir / name).exists() for name in (ITEM_FACTORS_FILE, ITEMS_FILE, META_FILE)):
        return False
    meta = json.loads(meta_path.read_text())
    return meta.get("source") == source and meta.get("hyperparameters") == asdict(params)


def git_sha() -> str:
    sha = os.environ.get("GITHUB_SHA")
    if sha:
        return sha[:7]
    try:
        out = subprocess.run(["git", "rev-parse", "--short=7", "HEAD"], capture_output=True, text=True, check=True)
        return out.stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "local"


def export(
    out_dir: str | Path,
    model: AlternatingLeastSquares,
    rating_matrix: RatingMatrix,
    data: MovieLens,
    params: Hyperparameters,
    dataset: str,
    source: dict[str, str],
    now: datetime,
    sha: str,
) -> dict:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    np.save(out_dir / ITEM_FACTORS_FILE, np.asarray(model.item_factors, dtype=np.float32))
    with open(out_dir / ITEMS_FILE, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["movielens_id", "imdb_id", "tmdb_id"])
        for movielens_id, imdb_id, tmdb_id in item_rows(rating_matrix.movie_ids, data.links):
            writer.writerow([movielens_id, imdb_id, "" if tmdb_id is None else tmdb_id])
    cutoff = datetime.fromtimestamp(int(data.ratings["timestamp"].max()), UTC).date().isoformat()
    meta = {
        "version": f"{dataset}-{now.date().isoformat()}-{sha}",
        "dataset": dataset,
        "data_cutoff": cutoff,
        "trained_at": now.isoformat(timespec="seconds"),
        "regularization": params.regularization,
        "hyperparameters": asdict(params),
        "users": int(rating_matrix.matrix.shape[0]),
        "items": int(rating_matrix.matrix.shape[1]),
        "ratings": int(rating_matrix.matrix.nnz),
        "source": source,
    }
    (out_dir / META_FILE).write_text(json.dumps(meta, indent=2) + "\n")
    return meta


def run(movielens_dir: str | Path, out_dir: str | Path, params: Hyperparameters, dataset: str, force: bool) -> dict:
    source = fingerprint(movielens_dir)
    if not force and is_current(out_dir, source, params):
        meta = json.loads((Path(out_dir) / META_FILE).read_text())
        print(f"Model {meta['version']} in {out_dir} is current; pass --force to retrain.")
        return meta
    data = load_movielens(movielens_dir)
    print(f"Loaded {data.ratings.height:,} ratings from {movielens_dir}.")
    rating_matrix = build_matrix(data.ratings)
    model = train_als(rating_matrix.matrix, params)
    meta = export(out_dir, model, rating_matrix, data, params, dataset, source, datetime.now(UTC), git_sha())
    print(f"Exported {meta['version']} ({meta['items']:,} items) to {out_dir}.")
    return meta


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--movielens", default="data/movielens", help="Directory with ratings.csv and links.csv")
    parser.add_argument("--out", default="models/ml-32m", help="Directory to write the exported model to")
    parser.add_argument("--dataset", default="ml-32m", help="Dataset name, used in the model version")
    parser.add_argument("--factors", type=int, default=Hyperparameters.factors)
    parser.add_argument("--regularization", type=float, default=Hyperparameters.regularization)
    parser.add_argument("--iterations", type=int, default=Hyperparameters.iterations)
    parser.add_argument("--force", action="store_true", help="Retrain even if the output is current")
    args = parser.parse_args(argv)
    params = Hyperparameters(factors=args.factors, regularization=args.regularization, iterations=args.iterations)
    run(args.movielens, args.out, params, args.dataset, args.force)
    return 0


if __name__ == "__main__":
    sys.exit(main())
