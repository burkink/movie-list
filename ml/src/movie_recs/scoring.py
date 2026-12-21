"""Score the For-you row from exported ALS item factors, using numpy only.

The API imports this module, so it must not need `implicit`, `polars` or `scipy` (spec §5.1, ADR 0003).
The exported model is three plain files written by `movie_recs.training`:

- `item_factors.npy`: float32, one row per MovieLens item
- `items.csv`: `movielens_id,imdb_id,tmdb_id`, in the same row order (`tmdb_id` may be empty)
- `meta.json`: `version`, `regularization` and the other training details
"""

from __future__ import annotations

import csv
import json
import re
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

# Confidence weights for the Owner's Watched films, as in the legacy model.
LIKED_CONFIDENCE = 4.5
WATCHED_CONFIDENCE = 3.0

ITEM_FACTORS_FILE = "item_factors.npy"
ITEMS_FILE = "items.csv"
META_FILE = "meta.json"

_IMDB_ID = re.compile(r"^tt(\d+)$")


def imdb_number(imdb_id: str) -> int | None:
    """`tt0111161` -> 111161, or None when it isn't an IMDb title ID."""
    match = _IMDB_ID.match(imdb_id)
    return int(match.group(1)) if match else None


def format_imdb_id(number: int) -> str:
    """111161 -> `tt0111161` (IMDb pads to at least 7 digits)."""
    return f"tt{number:07d}"


@dataclass(frozen=True)
class Model:
    """Item factors plus the IDs of each row."""

    item_factors: np.ndarray  # (items, factors), float32
    imdb_numbers: np.ndarray  # (items,), int64
    tmdb_ids: np.ndarray  # (items,), int64, 0 where MovieLens has no TMDB ID
    meta: dict
    _row_by_imdb: dict[int, int] = field(init=False, repr=False, compare=False)

    def __post_init__(self) -> None:
        n_items = self.item_factors.shape[0]
        if self.imdb_numbers.shape != (n_items,) or self.tmdb_ids.shape != (n_items,):
            raise ValueError("Item IDs don't line up with the item factors.")
        # MovieLens has a few IMDb IDs on more than one item: keep the first.
        rows: dict[int, int] = {}
        for row, number in enumerate(self.imdb_numbers.tolist()):
            if number > 0:
                rows.setdefault(number, row)
        object.__setattr__(self, "_row_by_imdb", rows)

    @property
    def version(self) -> str:
        return str(self.meta["version"])

    @property
    def regularization(self) -> float:
        return float(self.meta["regularization"])

    def row_of(self, imdb_id: str) -> int | None:
        number = imdb_number(imdb_id)
        return None if number is None else self._row_by_imdb.get(number)


def load_model(directory: str | Path) -> Model:
    directory = Path(directory)
    item_factors = np.load(directory / ITEM_FACTORS_FILE).astype(np.float32, copy=False)
    imdb_numbers, tmdb_ids = [], []
    with open(directory / ITEMS_FILE, newline="") as f:
        for row in csv.DictReader(f):
            imdb_numbers.append(imdb_number(row["imdb_id"]) or 0)
            tmdb_ids.append(int(row["tmdb_id"]) if row["tmdb_id"] else 0)
    meta = json.loads((directory / META_FILE).read_text())
    return Model(
        item_factors=item_factors,
        imdb_numbers=np.asarray(imdb_numbers, dtype=np.int64),
        tmdb_ids=np.asarray(tmdb_ids, dtype=np.int64),
        meta=meta,
    )


def fold_in(item_factors: np.ndarray, rows: np.ndarray, confidence: np.ndarray, regularization: float) -> np.ndarray:
    """Solve for one new user's factors against fixed item factors.

    The same least-squares step as `implicit`'s `recalculate_user`:
    x = (YᵀY + λI + Σ (cᵢ - 1) yᵢyᵢᵀ)⁻¹ Σ cᵢ yᵢ, over the items the user has.
    """
    y = item_factors.astype(np.float64)
    picked = y[rows]
    a = y.T @ y + regularization * np.eye(y.shape[1])
    a += picked.T @ ((confidence - 1.0)[:, None] * picked)
    b = picked.T @ confidence
    return np.linalg.solve(a, b)


@dataclass(frozen=True)
class Pick:
    tmdb_id: int
    imdb_id: str
    score: float


@dataclass(frozen=True)
class Recommendations:
    matched_watched: int
    items: list[Pick]


def sample_weights(scores: np.ndarray, temperature: float) -> np.ndarray:
    """exp((s - max) / T) on scores divided by the largest absolute score, as probabilities."""
    scale = float(np.max(np.abs(scores))) if scores.size else 0.0
    normalised = scores / scale if scale > 0 else np.zeros_like(scores)
    weights = np.exp((normalised - normalised.max()) / temperature)
    return weights / weights.sum()


def recommend(
    model: Model,
    watched: list[tuple[str, bool]],
    exclude_tmdb_ids: list[int] | set[int] = (),
    n: int = 12,
    pool_size: int = 100,
    temperature: float = 0.1,
    seed: int | None = None,
) -> Recommendations:
    """Fold the Owner in, drop what they've seen or excluded, and sample `n` from the top `pool_size`.

    `watched` is (imdb_id, liked) pairs. IDs MovieLens doesn't have are ignored. The result is sorted by
    score, never repeats a TMDB ID and never contains an excluded one. Items with no TMDB ID are skipped,
    since the site can't show them.
    """
    confidence_by_row: dict[int, float] = {}
    for imdb_id, liked in watched:
        row = model.row_of(imdb_id)
        if row is None:
            continue
        weight = LIKED_CONFIDENCE if liked else WATCHED_CONFIDENCE
        # The same film listed twice counts once, Liked winning.
        confidence_by_row[row] = max(weight, confidence_by_row.get(row, 0.0))
    if not confidence_by_row:
        return Recommendations(matched_watched=0, items=[])

    rows = np.fromiter(confidence_by_row.keys(), dtype=np.int64)
    confidence = np.fromiter(confidence_by_row.values(), dtype=np.float64)
    user = fold_in(model.item_factors, rows, confidence, model.regularization)
    scores = model.item_factors.astype(np.float64) @ user

    allowed = model.tmdb_ids > 0
    allowed[rows] = False
    excluded = np.fromiter(set(exclude_tmdb_ids), dtype=np.int64)
    if excluded.size:
        allowed &= ~np.isin(model.tmdb_ids, excluded)

    pool = _top_unique(scores, model.tmdb_ids, np.flatnonzero(allowed), pool_size)
    if pool.size == 0:
        return Recommendations(matched_watched=len(rows), items=[])

    rng = np.random.default_rng(seed)
    take = min(n, pool.size)
    chosen = rng.choice(pool, size=take, replace=False, p=sample_weights(scores[pool], temperature))
    chosen = chosen[np.argsort(-scores[chosen], kind="stable")]
    items = [
        Pick(
            tmdb_id=int(model.tmdb_ids[row]),
            imdb_id=format_imdb_id(int(model.imdb_numbers[row])),
            score=float(scores[row]),
        )
        for row in chosen
    ]
    return Recommendations(matched_watched=len(rows), items=items)


def _top_unique(scores: np.ndarray, tmdb_ids: np.ndarray, candidates: np.ndarray, size: int) -> np.ndarray:
    """The best-scoring `size` candidate rows, keeping one row per TMDB ID."""
    ranked = candidates[np.argsort(-scores[candidates], kind="stable")]
    _, first = np.unique(tmdb_ids[ranked], return_index=True)
    return ranked[np.sort(first)][:size]
