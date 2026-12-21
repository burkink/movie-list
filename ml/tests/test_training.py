import json

import numpy as np
import pytest
from movie_recs import training
from movie_recs.scoring import load_model, recommend
from movie_recs.training import Hyperparameters, build_matrix, fingerprint, item_rows, load_movielens, run

TINY = Hyperparameters(factors=2, regularization=0.05, iterations=3)


@pytest.fixture
def movielens(tmp_path):
    """A tiny MovieLens directory in the ml-32m CSV layout."""
    directory = tmp_path / "movielens"
    directory.mkdir()
    (directory / "ratings.csv").write_text(
        "userId,movieId,rating,timestamp\n"
        "1,101,4.5,1234567890\n1,102,5.0,1234567890\n1,103,3.0,1234567890\n"
        "2,101,4.0,1234567890\n2,102,4.5,1234567890\n2,104,5.0,1234567890\n"
        "3,102,3.5,1234567890\n3,103,4.0,1234567890\n3,104,4.5,1697068800\n"
    )
    # 104 has no TMDB ID; 105 has no ratings.
    (directory / "links.csv").write_text(
        "movieId,imdbId,tmdbId\n101,0133093,603\n102,1375666,27205\n103,0468569,155\n104,0816692,\n105,0482571,1124\n"
    )
    return directory


def test_load_movielens(movielens):
    data = load_movielens(movielens)
    assert data.ratings.height == 9
    assert data.links.height == 5
    assert data.links["tmdbId"].null_count() == 1


def test_load_movielens_missing_directory(tmp_path):
    with pytest.raises(FileNotFoundError, match="MovieLens"):
        load_movielens(tmp_path / "nowhere")


def test_build_matrix_uses_ratings_as_confidence(movielens):
    matrix = build_matrix(load_movielens(movielens).ratings)
    assert matrix.matrix.shape == (3, 4)
    assert matrix.movie_ids.tolist() == [101, 102, 103, 104]
    assert matrix.matrix[0, 1] == pytest.approx(5.0)
    assert matrix.matrix[2, 0] == 0


def test_item_rows_map_movielens_to_imdb_and_tmdb(movielens):
    data = load_movielens(movielens)
    rows = item_rows(np.array([101, 104, 999]), data.links)
    assert rows == [(101, "tt0133093", 603), (104, "tt0816692", None), (999, "", None)]


def test_run_exports_a_model_the_scorer_can_load(movielens, tmp_path):
    out = tmp_path / "model"
    meta = run(movielens, out, TINY, "ml-test", force=False)

    assert meta["version"].startswith("ml-test-")
    assert meta["data_cutoff"] == "2023-10-12"
    assert meta["hyperparameters"] == {"factors": 2, "regularization": 0.05, "iterations": 3, "random_state": 42}
    assert (meta["users"], meta["items"], meta["ratings"]) == (3, 4, 9)
    assert np.load(out / "item_factors.npy").shape == (4, 2)
    assert (out / "items.csv").read_text().splitlines() == [
        "movielens_id,imdb_id,tmdb_id",
        "101,tt0133093,603",
        "102,tt1375666,27205",
        "103,tt0468569,155",
        "104,tt0816692,",
    ]

    model = load_model(out)
    assert model.version == meta["version"]
    result = recommend(model, [("tt0133093", True)], n=2, pool_size=2, seed=0)
    assert result.matched_watched == 1
    # 101 is Watched and 104 has no TMDB ID, which leaves 102 and 103.
    assert sorted(p.tmdb_id for p in result.items) == [155, 27205]


def test_run_skips_training_when_the_export_is_current(movielens, tmp_path, mocker):
    out = tmp_path / "model"
    first = run(movielens, out, TINY, "ml-test", force=False)
    train = mocker.spy(training, "train_als")

    assert run(movielens, out, TINY, "ml-test", force=False) == first
    assert train.call_count == 0

    run(movielens, out, TINY, "ml-test", force=True)
    assert train.call_count == 1

    run(movielens, out, Hyperparameters(factors=3, iterations=3), "ml-test", force=False)
    assert train.call_count == 2
    assert json.loads((out / "meta.json").read_text())["hyperparameters"]["factors"] == 3


def test_run_retrains_when_the_ratings_change(movielens, tmp_path, mocker):
    out = tmp_path / "model"
    run(movielens, out, TINY, "ml-test", force=False)
    train = mocker.spy(training, "train_als")
    with open(movielens / "ratings.csv", "a") as f:
        f.write("4,101,2.0,1234567890\n")
    run(movielens, out, TINY, "ml-test", force=False)
    assert train.call_count == 1


def test_fingerprint_prefers_the_published_checksums(movielens):
    assert fingerprint(movielens)["ratings.csv"].startswith("size:")
    (movielens / "checksums.txt").write_text("cf12b74f  ratings.csv\n8f033867  links.csv\n")
    assert fingerprint(movielens) == {"ratings.csv": "cf12b74f", "links.csv": "8f033867"}


def test_main_parses_arguments(movielens, tmp_path):
    out = tmp_path / "model"
    args = ["--movielens", str(movielens), "--out", str(out), "--dataset", "ml-x", "--factors", "2"]
    assert training.main([*args, "--iterations", "2"]) == 0
    meta = json.loads((out / "meta.json").read_text())
    assert meta["dataset"] == "ml-x"
    assert meta["hyperparameters"]["iterations"] == 2
