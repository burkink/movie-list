import json

import numpy as np
import pytest
import scipy.sparse as sparse
from implicit.cpu.als import AlternatingLeastSquares
from movie_recs.scoring import (
    LIKED_CONFIDENCE,
    WATCHED_CONFIDENCE,
    Model,
    fold_in,
    format_imdb_id,
    imdb_number,
    load_model,
    recommend,
    sample_weights,
)

N_ITEMS = 80
REGULARIZATION = 0.05


@pytest.fixture(scope="module")
def als() -> AlternatingLeastSquares:
    """A small ALS model trained by `implicit` on random ratings."""
    rng = np.random.default_rng(7)
    users, items = 300, N_ITEMS
    mask = rng.random((users, items)) < 0.15
    ratings = np.where(mask, rng.integers(1, 11, size=(users, items)) / 2.0, 0.0).astype(np.float32)
    model = AlternatingLeastSquares(factors=8, regularization=REGULARIZATION, iterations=10, random_state=1)
    model.fit(sparse.csr_matrix(ratings), show_progress=False)
    return model


def model_from(als: AlternatingLeastSquares, tmdb_ids: np.ndarray | None = None) -> Model:
    imdb = np.arange(1, N_ITEMS + 1, dtype=np.int64) * 1000
    tmdb = np.arange(1, N_ITEMS + 1, dtype=np.int64) * 10 if tmdb_ids is None else tmdb_ids
    return Model(
        item_factors=np.asarray(als.item_factors, dtype=np.float32),
        imdb_numbers=imdb,
        tmdb_ids=tmdb,
        meta={"version": "fixture-1", "regularization": REGULARIZATION},
    )


def imdb(row: int) -> str:
    return format_imdb_id((row + 1) * 1000)


# Owner's Watched films, as rows of the fixture model: Liked or not.
WATCHED = {3: True, 10: False, 11: True, 25: True, 40: False, 41: False, 60: True}


def watched_pairs() -> list[tuple[str, bool]]:
    return [(imdb(row), liked) for row, liked in WATCHED.items()]


def test_fold_in_matches_implicit_recalculate_user(als):
    rows = np.array(list(WATCHED))
    confidence = np.array([LIKED_CONFIDENCE if liked else WATCHED_CONFIDENCE for liked in WATCHED.values()])
    user_items = sparse.csr_matrix(
        (confidence.astype(np.float32), (np.zeros(len(rows), dtype=int), rows)), shape=(1, N_ITEMS)
    )
    expected = als.recalculate_user(0, user_items)
    ours = fold_in(np.asarray(als.item_factors), rows, confidence, REGULARIZATION)
    np.testing.assert_allclose(ours, expected, rtol=1e-4, atol=1e-5)


def test_top_of_the_pool_matches_implicit_recommend(als):
    rows = np.array(list(WATCHED))
    confidence = np.array([LIKED_CONFIDENCE if liked else WATCHED_CONFIDENCE for liked in WATCHED.values()])
    user_items = sparse.csr_matrix(
        (confidence.astype(np.float32), (np.zeros(len(rows), dtype=int), rows)), shape=(1, N_ITEMS)
    )
    ids, _ = als.recommend(0, user_items, N=10, filter_already_liked_items=True, recalculate_user=True)
    # With the pool the same size as n, sampling takes the whole pool.
    result = recommend(model_from(als), watched_pairs(), n=10, pool_size=10, seed=0)
    assert [p.imdb_id for p in result.items] == [imdb(int(i)) for i in ids]


def test_never_returns_watched_excluded_or_duplicate_films(als):
    model = model_from(als)
    excluded = {10 * (row + 1) for row in (0, 1, 2, 4, 5, 6)}
    watched_tmdb = {10 * (row + 1) for row in WATCHED}
    for seed in range(50):
        result = recommend(model, watched_pairs(), exclude_tmdb_ids=excluded, n=12, pool_size=30, seed=seed)
        tmdb = [p.tmdb_id for p in result.items]
        assert len(tmdb) == 12
        assert len(set(tmdb)) == 12
        assert not set(tmdb) & excluded
        assert not set(tmdb) & watched_tmdb


def test_items_sharing_a_tmdb_id_appear_once(als):
    tmdb = np.repeat(np.arange(1, N_ITEMS // 2 + 1, dtype=np.int64) * 10, 2)  # every TMDB ID on two items
    model = model_from(als, tmdb)
    result = recommend(model, watched_pairs(), n=20, pool_size=20, seed=3)
    ids = [p.tmdb_id for p in result.items]
    assert len(ids) == len(set(ids))


def test_items_without_a_tmdb_id_are_skipped(als):
    tmdb = np.arange(1, N_ITEMS + 1, dtype=np.int64) * 10
    tmdb[::2] = 0
    result = recommend(model_from(als, tmdb), watched_pairs(), n=12, pool_size=40, seed=1)
    assert all(p.tmdb_id > 0 for p in result.items)
    assert len(result.items) == 12


def test_a_seed_makes_sampling_deterministic(als):
    model = model_from(als)
    first = recommend(model, watched_pairs(), n=12, pool_size=50, temperature=0.5, seed=42)
    again = recommend(model, watched_pairs(), n=12, pool_size=50, temperature=0.5, seed=42)
    assert first == again
    others = {tuple(p.tmdb_id for p in recommend(model, watched_pairs(), pool_size=50, seed=s).items) for s in range(5)}
    assert len(others) > 1


def test_items_are_ordered_by_score(als):
    result = recommend(model_from(als), watched_pairs(), n=12, pool_size=50, seed=9)
    scores = [p.score for p in result.items]
    assert scores == sorted(scores, reverse=True)


def test_unmatched_watched_films_are_ignored(als):
    model = model_from(als)
    base = recommend(model, watched_pairs(), seed=5)
    with_unknown = recommend(model, [*watched_pairs(), ("tt9999999", True), ("tt0000001", False)], seed=5)
    assert with_unknown == base
    assert base.matched_watched == len(WATCHED)


def test_nothing_matched_gives_no_items(als):
    result = recommend(model_from(als), [("tt9999999", True)], seed=0)
    assert result.matched_watched == 0
    assert result.items == []


def test_a_film_listed_twice_counts_once_and_liked_wins(als):
    model = model_from(als)
    once = recommend(model, [(imdb(3), True), (imdb(10), False)], n=5, pool_size=5)
    twice = recommend(model, [(imdb(3), False), (imdb(3), True), (imdb(10), False)], n=5, pool_size=5)
    assert twice.matched_watched == 2
    assert [p.tmdb_id for p in twice.items] == [p.tmdb_id for p in once.items]


def test_fewer_candidates_than_n_returns_what_is_left(als):
    model = model_from(als)
    excluded = [10 * (row + 1) for row in range(N_ITEMS) if row >= 20]
    result = recommend(model, watched_pairs(), exclude_tmdb_ids=excluded, n=50, pool_size=100, seed=0)
    # Rows 0-19 minus the Watched 3, 10 and 11.
    assert len(result.items) == 17


def test_sample_weights_favour_the_top_and_soften_with_temperature():
    scores = np.array([1.0, 0.9, 0.5])
    cold = sample_weights(scores, 0.1)
    warm = sample_weights(scores, 10.0)
    assert cold.sum() == pytest.approx(1.0)
    assert cold[0] > cold[1] > cold[2]
    assert warm[2] > cold[2]
    np.testing.assert_allclose(sample_weights(np.zeros(3), 0.1), [1 / 3] * 3)


def test_imdb_ids():
    assert imdb_number("tt0111161") == 111161
    assert imdb_number("nm0000001") is None
    assert imdb_number("tt") is None
    assert format_imdb_id(111161) == "tt0111161"
    assert format_imdb_id(12388280) == "tt12388280"


def test_load_model_reads_the_exported_files(tmp_path):
    np.save(tmp_path / "item_factors.npy", np.eye(3, dtype=np.float32))
    (tmp_path / "items.csv").write_text(
        "movielens_id,imdb_id,tmdb_id\n1,tt0114709,862\n2,tt0113497,\n3,tt0113228,15602\n"
    )
    (tmp_path / "meta.json").write_text(json.dumps({"version": "ml-test", "regularization": 0.05}))
    model = load_model(tmp_path)
    assert model.version == "ml-test"
    assert model.tmdb_ids.tolist() == [862, 0, 15602]
    assert model.row_of("tt0113228") == 2
    assert model.row_of("tt1") is None
