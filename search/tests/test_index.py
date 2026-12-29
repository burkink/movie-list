import json
import sqlite3

import numpy as np
import pytest
import tiny_index
from plot_search.index import Filters, PlotIndex
from tiny_index import FILMS, WordEmbedder, film


@pytest.fixture(autouse=True)
def small_boost(monkeypatch):
    tiny_index.lower_boost(monkeypatch)


@pytest.fixture
def embedder():
    return WordEmbedder()


@pytest.fixture
def make_index(tmp_path, embedder):
    return lambda films=FILMS: tiny_index.build(tmp_path, embedder, films)


@pytest.fixture
def index(make_index, embedder):
    return PlotIndex(make_index(), embedder)


def ids(matches):
    return [match.tmdb_id for match in matches]


def test_finds_the_film_that_fits_with_its_plot(index):
    match = index.search("a gardener and roses")[0]
    assert (match.tmdb_id, match.title, match.year, match.article) == (5, "No Year", None, "No Year (None film)")
    assert match.plot == match.passage == "A gardener grows roses."


def test_the_last_words_of_a_long_plot_are_found(index):
    match = index.search("the lighthouse keeper drowns", hidden_gems=True)[0]
    assert match.tmdb_id == 3
    assert match.passage.endswith("At last the lighthouse keeper drowns.")
    assert len(match.passage) < len(match.plot)


def test_finds_a_film_by_what_its_plot_doesnt_say(index):
    assert ids(index.search("gambling", hidden_gems=True))[0] == 2


def test_finds_films_when_there_are_few_themes(make_index, embedder):
    films = [film(1, "Heat", 1995, "A heist."), film(2, "Cold", 1996, "A snowman.", categories=["Films about ice"])]
    assert ids(PlotIndex(make_index(films), embedder).search("heist"))[0] == 1


def test_two_films_with_one_title_both_stay(index):
    assert {1, 2} <= set(ids(index.search("heat")))


def test_popular_films_go_first_unless_hidden_gems(index):
    search = "thieves plan a bank heist and a detective follows"
    assert ids(index.search(search))[0] == 4
    assert ids(index.search(search, hidden_gems=True))[0] == 1


@pytest.mark.parametrize(
    "filters, expected",
    [
        (Filters(decade=1990), {1, 3}),
        (Filters(genre="Crime"), {1, 4}),
        (Filters(genre="Romance"), {3}),
        (Filters(language="de"), {4}),
        (Filters(decade=1990, genre="Crime", language="en"), {1}),
        (Filters(decade=1950), set()),
        (Filters(genre="Unknown"), set()),
        (Filters(language="xx"), set()),
    ],
)
def test_filters(index, filters, expected):
    assert set(ids(index.search("bank heist", filters))) == expected


def test_leaves_out_films(index):
    assert set(ids(index.search("bank heist", exclude_tmdb_ids={4, 999}))) == {1, 2, 3, 5}


def test_returns_30_films_once_each_best_first(make_index, embedder):
    films = [film(n, f"Film {n}", 2000, "A dog runs home. " * 60) for n in range(1, 41)]
    matches = PlotIndex(make_index(films), embedder).search("a dog runs")
    assert len(set(ids(matches))) == len(matches) == 30
    assert [m.score for m in matches] == sorted((m.score for m in matches), reverse=True)
    assert len(PlotIndex(make_index(films), embedder).search("a dog runs", n=5)) == 5


@pytest.mark.parametrize(
    "description", ["the and of", '"heist" OR (', "keywords:heist NEAR(a b) -x *", "🎬🎬🎬", "l'été"]
)
def test_any_text_is_safe(index, description):
    assert len(index.search(description)) == len(FILMS)


def test_describes_itself(index, make_index):
    assert index.version == "2026-01-01-0000-bge-small-en-v1.5"
    assert index.meta["films"] == 5
    assert index.meta["themes"] == 3
    assert index.meta["genres"] == {"Comedy": 1, "Crime": 2, "Drama": 1, "Romance": 1}
    assert index.meta["languages"] == {"en": 3, "de": 1}
    assert index.meta["decades"] == {"1970": 1, "1980": 1, "1990": 2}
    assert index.meta["settings"]["model"] == "bge-small-en-v1.5"


def test_vectors_are_bytes(make_index):
    vectors = np.load(make_index() / "vectors.npy")
    assert vectors.dtype == np.int8
    assert np.abs(vectors).max() == 127


def test_refuses_files_that_dont_belong_together(make_index, embedder):
    folder = make_index()
    np.save(folder / "vectors.npy", np.load(folder / "vectors.npy")[:-1])
    with pytest.raises(ValueError, match="don't line up"):
        PlotIndex(folder, embedder)


def test_a_rebuild_embeds_only_changed_plots(make_index, embedder):
    make_index()
    before = embedder.embedded
    changed = [*FILMS[:-1], film(5, "No Year", None, "A gardener grows tulips.")]
    folder = make_index(changed)
    assert embedder.embedded == before + 1
    assert PlotIndex(folder, embedder).search("tulips")[0].tmdb_id == 5
    assert json.loads((folder / "index.json").read_text())["films"] == 5


@pytest.fixture
def add(tmp_path, embedder):
    """The index of FILMS[:3], then the same with more films added."""

    def run(films=FILMS[3:], languages=None):
        for name in ("live", "new"):
            (tmp_path / name).mkdir()
        live = tiny_index.build(tmp_path / "live", embedder, FILMS[:3])
        before = embedder.embedded
        new = tiny_index.build(tmp_path / "new", embedder, films, live, languages)
        return new, embedder.embedded - before

    return run


def test_adding_films_gives_the_same_results_as_building_all(add, make_index, embedder):
    added, whole = PlotIndex(add()[0], embedder), PlotIndex(make_index(), embedder)
    for search in ("thieves plan a bank heist", "a gardener and roses", "gambling", "the lighthouse keeper drowns"):
        for hidden_gems in (False, True):
            ours = added.search(search, hidden_gems=hidden_gems)
            theirs = whole.search(search, hidden_gems=hidden_gems)
            assert ids(ours) == ids(theirs)
            assert [m.passage for m in ours] == [m.passage for m in theirs]
            assert [m.score for m in ours] == pytest.approx([m.score for m in theirs], abs=0.05)
    assert added.meta == whole.meta


def test_only_the_new_films_are_embedded(add):
    _, embedded = add([film(9, "New", 2027, "A dentist finds a map.", categories=["Films about maps"])])
    assert embedded == 2  # one passage and one theme


def test_known_films_only_get_their_number_of_languages(add, embedder):
    new, embedded = add([], {1: 100, 999: 50})
    assert embedded == 0
    with sqlite3.connect(new / "plots.sqlite") as db:
        assert db.execute("SELECT count(*) FROM without_plot").fetchone() == (2,)  # replaced, not added twice
    index = PlotIndex(new, embedder)
    assert index.meta["films"] == 3
    assert ids(index.search("thieves plan a bank heist"))[0] == 1
    assert index.search("bank heist")[0].plot == FILMS[0]["plot"]


def test_refuses_to_overwrite_the_live_index(add):
    folder, _ = add([])
    with pytest.raises(ValueError, match="overwritten"):
        tiny_index.build(folder.parent, WordEmbedder(), [], folder)
    assert (folder / "plots.sqlite").exists()


def test_refuses_to_add_to_an_index_with_other_settings(add, monkeypatch, tmp_path):
    folder, _ = add([])
    (tmp_path / "next").mkdir()
    monkeypatch.setattr(tiny_index.build_index, "PASSAGE_TOKENS", 100)
    with pytest.raises(ValueError, match="other settings"):
        tiny_index.build(tmp_path / "next", WordEmbedder(), [], folder)
