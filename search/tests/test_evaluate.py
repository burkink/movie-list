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


def report(hits, of=28):
    return evaluate.Report([evaluate.Found("s", "f", 1 if i < hits else None) for i in range(of)], 0.0)


@pytest.mark.parametrize(
    ("films", "hits", "live_films", "live_hits", "expected"),
    [
        (21_000, 23, None, None, []),
        (21_000, 22, None, None, ["need 80%"]),
        (21_000, 23, 21_500, 23, []),
        (21_000, 24, 21_500, 23, []),
        (21_000, 23, 21_500, 24, ["find 23 films, and 24"]),
        (950, 23, 1000, 23, []),
        (949, 23, 1000, 23, ["949 films, over 5% fewer than the live one's 1,000"]),
        (949, 20, 1000, 23, ["need 80%", "find 20 films, and 23", "over 5% fewer"]),
    ],
)
def test_a_worse_index_must_not_go_live(films, hits, live_films, live_hits, expected):
    found = evaluate.problems(films, report(hits), live_films, None if live_hits is None else report(live_hits))
    assert len(found) == len(expected)
    assert all(part in problem for part, problem in zip(expected, found, strict=True))


def test_compares_with_the_live_index(tmp_path, monkeypatch, capsys):
    tiny_index.lower_boost(monkeypatch)
    embedder = tiny_index.WordEmbedder()
    monkeypatch.setattr(evaluate, "Embedder", lambda *args, **kwargs: embedder)
    monkeypatch.setattr(evaluate.models, "download", lambda client, model, directory: directory / model.name)
    search = {"search": "a gardener and roses", "expected": [["No Year (None film)"]]}
    monkeypatch.setattr(evaluate, "load_searches", lambda: {"test": [search], "tuning": [search]})
    for folder in ("new", "live", "data/index"):
        (tmp_path / folder).mkdir(parents=True)
    # The new index has lost one of the five films, but not the one that is searched for.
    new = tiny_index.build(tmp_path / "new", embedder, tiny_index.FILMS[1:])
    new.rename(tmp_path / "data" / "index" / evaluate.models.SMALL.name)
    live = tiny_index.build(tmp_path / "live", embedder)

    command = ["evaluate", "--data", str(tmp_path / "data")]
    monkeypatch.setattr("sys.argv", command)
    evaluate.main()
    monkeypatch.setattr("sys.argv", [*command, "--live", str(live)])
    with pytest.raises(SystemExit, match="4 films, over 5% fewer than the live one's 5"):
        evaluate.main()
    assert "Live index 2026-01-01-0000-bge-small-en-v1.5, 5 films" in capsys.readouterr().out


def test_the_search_file_is_complete():
    searches = evaluate.load_searches()
    assert len(searches["test"]) == 16
    assert not {s["search"] for s in searches["test"]} & {s["search"] for s in searches["tuning"]}
    for search in searches["test"] + searches["tuning"]:
        assert 3 <= len(search["search"]) <= 300
        assert search["expected"] and all(search["expected"])


def test_lists_what_a_search_finds(index):
    assert "  1. No Year (None)" in evaluate.show(index, "a gardener and roses")
