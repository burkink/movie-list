import pytest
from conftest import SECRET, imdb, tmdb
from fastapi.testclient import TestClient
from rec_api.app import create_app

AUTH = {"Authorization": f"Bearer {SECRET}"}
WATCHED = [{"imdb_id": imdb(row), "liked": row % 2 == 0} for row in (0, 1, 2, 5, 8)]


def body(**overrides):
    return {"watched": WATCHED, "exclude_tmdb_ids": [], "seed": 1, **overrides}


def test_healthz_reports_the_model_version(client):
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"model_version": "ml-fixture-2026-12-21-abc1234"}


def test_recommendations(client):
    excluded = [tmdb(row) for row in (3, 4, 6)]
    response = client.post("/v1/recommendations", json=body(exclude_tmdb_ids=excluded), headers=AUTH)
    assert response.status_code == 200
    data = response.json()
    assert data["model_version"] == "ml-fixture-2026-12-21-abc1234"
    assert data["matched_watched"] == 5
    items = data["items"]
    assert len(items) == 12
    ids = [item["tmdb_id"] for item in items]
    assert len(set(ids)) == 12
    assert not set(ids) & {*excluded, *(tmdb(row) for row in (0, 1, 2, 5, 8))}
    assert [item["score"] for item in items] == sorted((item["score"] for item in items), reverse=True)
    assert all(item["imdb_id"].startswith("tt") for item in items)


def test_a_seed_makes_the_response_deterministic(client):
    first = client.post("/v1/recommendations", json=body(seed=7), headers=AUTH).json()
    again = client.post("/v1/recommendations", json=body(seed=7), headers=AUTH).json()
    assert first == again


def test_defaults_apply(client):
    response = client.post("/v1/recommendations", json={"watched": WATCHED}, headers=AUTH)
    assert response.status_code == 200
    assert len(response.json()["items"]) == 12


def test_unmatched_films_are_ignored(client):
    watched = [*WATCHED, {"imdb_id": "tt9999999", "liked": True}]
    response = client.post("/v1/recommendations", json=body(watched=watched), headers=AUTH)
    assert response.json()["matched_watched"] == 5


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": "Bearer wrong"}, {"Authorization": SECRET}, {"Authorization": f"Basic {SECRET}"}],
)
def test_missing_or_wrong_secret_is_401(client, headers):
    response = client.post("/v1/recommendations", json=body(), headers=headers)
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_secret_is_checked_before_the_body(client):
    response = client.post("/v1/recommendations", json={"watched": "nope"})
    assert response.status_code == 401


@pytest.mark.parametrize(
    "payload",
    [
        {},
        body(watched=[]),
        body(watched=[{"imdb_id": "0111161", "liked": True}]),
        body(watched=[{"imdb_id": "tt0111161"}]),
        body(exclude_tmdb_ids=[0]),
        body(n=0),
        body(n=51),
        body(n=20, pool_size=10),
        body(temperature=0),
        body(seed=-1),
        body(extra=True),
    ],
)
def test_invalid_body_is_422(client, payload):
    response = client.post("/v1/recommendations", json=payload, headers=AUTH)
    assert response.status_code == 422


def test_no_matched_watched_film_is_422(client):
    response = client.post(
        "/v1/recommendations", json=body(watched=[{"imdb_id": "tt9999999", "liked": True}]), headers=AUTH
    )
    assert response.status_code == 422
    assert "match MovieLens" in response.json()["detail"]


def test_startup_needs_the_secret(model_dir, monkeypatch):
    monkeypatch.setenv("MODEL_DIR", str(model_dir))
    monkeypatch.delenv("REC_API_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="REC_API_SECRET"):
        with TestClient(create_app()):
            pass
