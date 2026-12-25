"""Which films get into the catalogue (spec §5.1). Pure functions, so every rule is unit-tested."""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from enum import StrEnum

from plot_search.build.settings import (
    ALWAYS_IN,
    ALWAYS_OUT,
    EXCLUDED_COUNTRIES,
    MIN_PLOT_WORDS,
    MIN_WIKIPEDIA_LANGUAGES,
)

ENGLISH = "en"


class Removed(StrEnum):
    """Why a film is not in the catalogue."""

    LANGUAGES = "too few Wikipedia languages"
    ONLY_EXCLUDED_COUNTRIES = "only excluded countries"
    CO_PRODUCTION = "excluded country, not in English"
    ALWAYS_OUT = "on the always-out list"
    DUPLICATE = "same TMDB ID as another film"
    NO_PLOT = "no plot section"
    SHORT_PLOT = "plot too short"


@dataclass(frozen=True)
class Candidate:
    """A film found on Wikidata, before its plot is read."""

    item: str  # Wikidata ID
    article: str  # English Wikipedia title
    tmdb_id: int
    imdb_id: str
    year: int | None
    countries: tuple[str, ...]  # ISO codes, or the name of a country without one
    languages: tuple[str, ...]  # ISO 639-1 codes, or the name of a language without one
    genres: tuple[str, ...]
    wikipedia_languages: int


def country_rule(countries: Iterable[str], languages: Iterable[str]) -> Removed | None:
    """
    Out if every country is excluded, or if some are and the film isn't in English. A film with no country on Wikidata
    stays. A co-production with no language on Wikidata is out: English can't be shown.
    """
    countries = set(countries)
    excluded = countries & EXCLUDED_COUNTRIES
    if not excluded:
        return None
    if excluded == countries:
        return Removed.ONLY_EXCLUDED_COUNTRIES
    return None if ENGLISH in languages else Removed.CO_PRODUCTION


def reason_to_remove(film: Candidate, watched: frozenset[int]) -> Removed | None:
    """The rules that don't need the plot. Watched films skip the language count, but not the country rule."""
    if film.tmdb_id in ALWAYS_OUT:
        return Removed.ALWAYS_OUT
    if film.tmdb_id in ALWAYS_IN:
        return None
    if film.wikipedia_languages < MIN_WIKIPEDIA_LANGUAGES and film.tmdb_id not in watched:
        return Removed.LANGUAGES
    return country_rule(film.countries, film.languages)


def plot_rule(plot: str) -> Removed | None:
    if not plot:
        return Removed.NO_PLOT
    return Removed.SHORT_PLOT if len(plot.split()) < MIN_PLOT_WORDS else None


def without_duplicates(films: Iterable[Candidate]) -> tuple[list[Candidate], int]:
    """One film per TMDB ID, the one in most languages, and how many were dropped. Never compares titles."""
    best: dict[int, Candidate] = {}
    total = 0
    for film in films:
        total += 1
        other = best.get(film.tmdb_id)
        if other is None or (film.wikipedia_languages, other.item) > (other.wikipedia_languages, film.item):
            best[film.tmdb_id] = film
    return sorted(best.values(), key=lambda f: f.tmdb_id), total - len(best)


def title_of(article: str) -> str:
    """The film's title from its article's: "Heat (1995 film)" → "Heat". Other brackets stay."""
    return re.sub(r"\s+\([^()]*\bfilms?\b[^()]*\)$", "", article)
