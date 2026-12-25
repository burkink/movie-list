import pytest
import tiny_index
from plot_search.build import evaluate
from plot_search.index import PlotIndex


@pytest.fixture
def index(tmp_path, monkeypatch):
    tiny_index.lower_boost(monkeypatch)
    embedder = tiny_index.WordEmbedder()
    return PlotIndex(tiny_index.build(tmp_path, embedder), embedder)


def test_scores_expected_films(index, monkeypatch):
    monkeypatch.setattr(evaluate, "CANDIDATES", 1)
    searches = [
        {"search": "a gardener and roses", "expected": [["No Year (None film)"]]},
        {
            "search": "thieves plan a bank heist in Berlin",
            "expected": [["Remake", "Bankraub (1972 film)"], ["Heat (1995 film)"], ["Gone"]],
        },
    ]
    report = evaluate.score(index, searches)
    assert [film.place for film in report.films] == [1, 1, 3, None]
    assert report.share(1) == 0.5
    text = evaluate.describe("Test searches", report)
    assert "2 of 4 expected films" in text
    assert "missed: Heat (1995 film), place 3" in text
    assert "missed: Gone, below 1000" in text


def test_the_search_file_is_complete():
    searches = evaluate.load_searches()
    assert len(searches["test"]) == 16
    assert not {s["search"] for s in searches["test"]} & {s["search"] for s in searches["tuning"]}
    for search in searches["test"] + searches["tuning"]:
        assert 3 <= len(search["search"]) <= 300
        assert search["expected"] and all(search["expected"])


def test_lists_what_a_search_finds(index):
    assert "  1. No Year (None)" in evaluate.show(index, "a gardener and roses")
