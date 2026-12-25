from dataclasses import replace

import pytest
from plot_search.build import rules
from plot_search.build.rules import (
    Candidate,
    Removed,
    country_rule,
    plot_rule,
    reason_to_remove,
    title_of,
    without_duplicates,
)
from plot_search.build.settings import AFRICA, EXCLUDED_COUNTRIES, SOUTH_AMERICA

FILM = Candidate(
    item="Q1",
    article="Heat (1995 film)",
    tmdb_id=949,
    imdb_id="tt0113277",
    year=1995,
    countries=("US",),
    languages=("en",),
    genres=("crime film",),
    wikipedia_languages=50,
)
NOBODY = frozenset()


@pytest.mark.parametrize(
    ("countries", "languages", "expected"),
    [
        (["US"], ["en"], None),
        (["FR", "BE"], ["fr"], None),
        (["IN"], ["hi"], Removed.ONLY_EXCLUDED_COUNTRIES),
        (["IN"], ["en"], Removed.ONLY_EXCLUDED_COUNTRIES),  # English doesn't rescue a film with no other country
        (["BR", "AR"], ["pt"], Removed.ONLY_EXCLUDED_COUNTRIES),
        (["CN", "US"], ["en", "zh"], None),
        (["BR", "FR"], ["pt"], Removed.CO_PRODUCTION),
        (["CN", "US"], [], Removed.CO_PRODUCTION),  # no language on Wikidata
        ([], ["hi"], None),  # no country on Wikidata
        (["HK"], ["zh"], None),
        (["TW", "MX"], ["es"], None),
        (["EG"], ["ar"], Removed.ONLY_EXCLUDED_COUNTRIES),
    ],
)
def test_country_rule(countries, languages, expected):
    assert country_rule(countries, languages) == expected


def test_excluded_countries_are_the_owners_choice():
    assert len(AFRICA) == 54
    assert len(SOUTH_AMERICA) == 12
    assert EXCLUDED_COUNTRIES == AFRICA | SOUTH_AMERICA | {"IN", "CN"}
    assert not EXCLUDED_COUNTRIES & {"FR", "ES", "HK", "TW", "MO", "MX", "CU", "US", "GB"}


def test_ten_wikipedia_languages_are_enough():
    assert reason_to_remove(replace(FILM, wikipedia_languages=10), NOBODY) is None
    assert reason_to_remove(replace(FILM, wikipedia_languages=9), NOBODY) == Removed.LANGUAGES


def test_watched_films_skip_the_language_count_but_not_the_country_rule():
    watched = frozenset({FILM.tmdb_id})
    assert reason_to_remove(replace(FILM, wikipedia_languages=1), watched) is None
    indian = replace(FILM, countries=("IN",), languages=("hi",))
    assert reason_to_remove(indian, watched) == Removed.ONLY_EXCLUDED_COUNTRIES


def test_single_films_can_be_forced_in_or_out(monkeypatch):
    unwanted = replace(FILM, countries=("IN",), wikipedia_languages=1)
    monkeypatch.setattr(rules, "ALWAYS_IN", frozenset({FILM.tmdb_id}))
    assert reason_to_remove(unwanted, NOBODY) is None
    monkeypatch.setattr(rules, "ALWAYS_OUT", frozenset({FILM.tmdb_id}))
    assert reason_to_remove(FILM, NOBODY) == Removed.ALWAYS_OUT


def test_plot_needs_100_words():
    assert plot_rule("") == Removed.NO_PLOT
    assert plot_rule("word " * 99) == Removed.SHORT_PLOT
    assert plot_rule("word " * 100) is None


def test_films_with_the_same_title_are_all_kept():
    remake = replace(FILM, item="Q2", article="Heat (1986 film)", tmdb_id=2, year=1986)
    kept, dropped = without_duplicates([FILM, remake])
    assert {f.tmdb_id for f in kept} == {949, 2}
    assert dropped == 0


def test_one_film_per_tmdb_id_the_best_known_one():
    lesser = replace(FILM, item="Q0", wikipedia_languages=12)
    for order in ([FILM, lesser], [lesser, FILM]):
        kept, dropped = without_duplicates(order)
        assert (kept, dropped) == ([FILM], 1)


@pytest.mark.parametrize(
    ("article", "title"),
    [
        ("Heat (1995 film)", "Heat"),
        ("Devdas (2002 Hindi film)", "Devdas"),
        ("Serendipity (film)", "Serendipity"),
        ("The Apartment", "The Apartment"),
        ("Birdman or (The Unexpected Virtue of Ignorance)", "Birdman or (The Unexpected Virtue of Ignorance)"),
    ],
)
def test_title_of(article, title):
    assert title_of(article) == title
