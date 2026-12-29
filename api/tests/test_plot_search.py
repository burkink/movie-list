import json

import pytest
import tiny_index
from conftest import SECRET
from fastapi.testclient import TestClient
from movie_recs.scoring import load_model
from plot_search.index import PlotIndex
from rec_api.app import create_app

URL = "/v1/plot-search"
AUTH = {"Authorization": f"Bearer {SECRET}"}
VERSION = "2026-01-01-0000-bge-small-en-v1.5"


@pytest.fixture
def search_client(model_dir, tmp_path, monkeypatch):
    tiny_index.lower_boost(monkeypatch)
    embedder = tiny_index.WordEmbedder()
    index = PlotIndex(tiny_index.build(tmp_path, embedder), embedder)
    with TestClient(create_app(load_model(model_dir), SECRET, index)) as test_client:
        yield test_client


def body(**overrides):
    return {"description": "thieves plan a bank heist in Berlin", **overrides}


def found(client, **overrides):
    response = client.post(URL, json=body(**overrides), headers=AUTH)
    assert response.status_code == 200
    return [candidate["tmdb_id"] for candidate in response.json()["candidates"]]


def test_finds_films_with_their_plots(search_client):
    response = search_client.post(URL, json=body(), headers=AUTH)
    assert response.status_code == 200
    data = response.json()
    assert data["plot_index_version"] == VERSION
    assert len(data["candidates"]) == 5
    best = data["candidates"][0]
    assert isinstance(best.pop("score"), float)
    assert best == {
        "tmdb_id": 4,
        "title": "Bankraub",
        "year": 1972,
        "plot": "Thieves plan a bank heist in Berlin.",
        "passage": "Thieves plan a bank heist in Berlin.",
        "article_url": "https://en.wikipedia.org/wiki/Bankraub_(1972_film)",
    }


def test_the_passage_is_the_part_that_fits(search_client):
    response = search_client.post(URL, json=body(description="the lighthouse keeper drowns"), headers=AUTH)
    best = response.json()["candidates"][0]
    assert best["title"] == "Long Story"
    assert best["passage"].endswith("At last the lighthouse keeper drowns.")
    assert len(best["passage"]) < len(best["plot"])


def test_filters_and_left_out_films(search_client):
    assert found(search_client, decade=1970, genre="Crime", language="de") == [4]
    assert set(found(search_client, decade=1990)) == {1, 3}
    assert 4 not in found(search_client, exclude_tmdb_ids=[4, 999])


def test_hidden_gems_turns_the_boost_off(search_client):
    vague = {"description": "someone somewhere"}
    assert found(search_client, **vague)[0] == 4
    scores = {}
    for gems in (False, True):
        data = search_client.post(URL, json=body(**vague, hidden_gems=gems), headers=AUTH).json()
        scores[gems] = {c["tmdb_id"]: c["score"] for c in data["candidates"]}
    assert scores[False][4] - scores[True][4] == pytest.approx(1.5)


@pytest.mark.parametrize("filters", [{"decade": 1880}, {"genre": "Opera"}, {"language": "xx"}])
def test_filters_with_no_films_give_an_empty_list(search_client, filters):
    assert found(search_client, **filters) == []


def test_health_reports_both_versions(search_client):
    assert search_client.get("/health").json() == {
        "model_version": "ml-fixture-2026-12-21-abc1234",
        "plot_index_version": VERSION,
    }


@pytest.mark.parametrize("payload", [body(), {"description": 1}, {}])
@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer wrong"}])
def test_the_secret_is_checked_first(search_client, payload, headers):
    assert search_client.post(URL, json=payload, headers=headers).status_code == 401


@pytest.mark.parametrize(
    "payload",
    [
        {},
        body(description="ab"),
        body(description="  ab  "),
        body(description="a" * 301),
        body(decade=1995),
        body(decade=0),
        body(genre=""),
        body(language="German"),
        body(exclude_tmdb_ids=[0]),
        body(exclude_tmdb_ids=[2**63]),
        body(n=50),
    ],
)
def test_invalid_body_is_422(search_client, payload):
    assert search_client.post(URL, json=payload, headers=AUTH).status_code == 422


@pytest.mark.parametrize("description", ["abc", "a" * 300, "  abc  ", "🎬🎬🎬", '"heist" OR (', "l'été"])
def test_any_text_of_the_right_length_is_fine(search_client, description):
    assert len(found(search_client, description=description)) == 5


@pytest.mark.parametrize(
    "payload",
    [
        body(description="a very private heist", n=1),
        body(description="a very private heist \ud800"),
        {"description": "a very private heist", "\ud800": 1},
        [body(description="a very private heist")],
        body(description="a very private heist" * 20),
    ],
)
def test_error_answers_dont_repeat_the_description(search_client, caplog, capfd, payload):
    headers = {**AUTH, "Content-Type": "application/json"}
    with caplog.at_level("DEBUG"):
        response = search_client.post(URL, content=json.dumps(payload), headers=headers)
    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"]
    captured = capfd.readouterr()
    assert "private" not in response.text + caplog.text + captured.out + captured.err


def test_never_logs_descriptions(search_client, caplog, capfd):
    with caplog.at_level("DEBUG"):
        found(search_client, description="a very private heist")
    captured = capfd.readouterr()
    assert "private" not in caplog.text + captured.out + captured.err


def test_without_an_index_only_plot_search_is_off(client):
    assert client.post(URL, json=body(), headers=AUTH).status_code == 503
    assert client.post(URL, json=body()).status_code == 401


def test_an_index_needs_its_embedding_model(model_dir, tmp_path, monkeypatch):
    monkeypatch.setenv("MODEL_DIR", str(model_dir))
    monkeypatch.setenv("REC_API_SECRET", SECRET)
    monkeypatch.setenv("PLOT_INDEX_DIR", str(tmp_path))
    monkeypatch.delenv("EMBEDDING_MODEL_DIR", raising=False)
    with pytest.raises(RuntimeError, match="EMBEDDING_MODEL_DIR"):
        with TestClient(create_app()):
            pass
