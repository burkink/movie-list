import json

import numpy as np
import pytest
from fastapi.testclient import TestClient
from rec_api.app import create_app

SECRET = "test-secret"
N_ITEMS = 40


def imdb(row: int) -> str:
    return f"tt{(row + 1) * 1000:07d}"


def tmdb(row: int) -> int:
    return (row + 1) * 10


@pytest.fixture(scope="session")
def model_dir(tmp_path_factory):
    """A tiny exported model: random factors, no MovieLens download."""
    directory = tmp_path_factory.mktemp("model")
    rng = np.random.default_rng(0)
    np.save(directory / "item_factors.npy", rng.normal(0, 0.3, size=(N_ITEMS, 6)).astype(np.float32))
    rows = [f"{row + 1},{imdb(row)},{tmdb(row)}" for row in range(N_ITEMS)]
    (directory / "items.csv").write_text("movielens_id,imdb_id,tmdb_id\n" + "\n".join(rows) + "\n")
    (directory / "meta.json").write_text(
        json.dumps({"version": "ml-fixture-2026-12-21-abc1234", "regularization": 0.05})
    )
    return directory


@pytest.fixture
def client(model_dir, monkeypatch):
    monkeypatch.setenv("MODEL_DIR", str(model_dir))
    monkeypatch.setenv("REC_API_SECRET", SECRET)
    with TestClient(create_app()) as test_client:
        yield test_client
