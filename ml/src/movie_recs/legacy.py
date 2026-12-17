"""Pure helpers for importing the legacy Streamlit film list into Neon (spec §13).

No network or database access here, so everything is unit-tested. The script in
``ml/scripts/migrate_legacy.py`` does the I/O.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

# Undated legacy films get a synthetic creation time so "recently watched" keeps the
# legacy order: a higher legacy index means added later. Real additions made on the new
# site get now(), which is always later than these.
SYNTHETIC_CREATED_AT_BASE = datetime(2020, 1, 1, tzinfo=UTC)

TOP_CAST = 10


def synthetic_created_at(legacy_index: int) -> datetime:
    """Deterministic creation time from the legacy index, one minute apart."""
    return SYNTHETIC_CREATED_AT_BASE + timedelta(minutes=legacy_index)


def _names(items: list[dict[str, Any]] | None, key: str = "name") -> list[str]:
    seen: list[str] = []
    for item in items or []:
        value = item.get(key)
        if value and value not in seen:
            seen.append(value)
    return seen


def pick_trailer_key(videos: list[dict[str, Any]] | None) -> str | None:
    """The best YouTube trailer: official trailers first, then any trailer, then a teaser."""
    youtube = [v for v in videos or [] if v.get("site") == "YouTube" and v.get("key")]

    def rank(v: dict[str, Any]) -> tuple[int, int]:
        kind = {"Trailer": 0, "Teaser": 1}.get(v.get("type", ""), 2)
        return (kind, 0 if v.get("official") else 1)

    candidates = sorted((v for v in youtube if v.get("type") in ("Trailer", "Teaser")), key=rank)
    return candidates[0]["key"] if candidates else None


def _parse_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def film_row(details: dict[str, Any], fetched_at: datetime) -> dict[str, Any]:
    """Map TMDB ``/movie/{id}?append_to_response=credits,videos`` to a ``films`` row."""
    credits = details.get("credits") or {}
    crew = credits.get("crew") or []
    cast = sorted(credits.get("cast") or [], key=lambda c: c.get("order", 1_000_000))
    release_date = _parse_date(details.get("release_date"))
    revenue = details.get("revenue") or None  # TMDB uses 0 for unknown
    runtime = details.get("runtime") or None
    vote_average = details.get("vote_average")

    return {
        "tmdb_id": details["id"],
        "imdb_id": details.get("imdb_id") or None,
        "title": details.get("title") or details.get("original_title") or "",
        "original_title": details.get("original_title"),
        "year": release_date.year if release_date else None,
        "release_date": release_date,
        "overview": details.get("overview") or None,
        "poster_path": details.get("poster_path"),
        "trailer_key": pick_trailer_key((details.get("videos") or {}).get("results")),
        "genres": _names(details.get("genres")),
        "directors": _names([c for c in crew if c.get("job") == "Director"]),
        "writers": _names([c for c in crew if c.get("department") == "Writing"]),
        "top_cast": _names(cast[:TOP_CAST]),
        "countries": _names(details.get("production_countries")),
        "languages": _names(details.get("spoken_languages"), key="english_name"),
        "runtime": runtime,
        "vote_average": vote_average if vote_average else None,
        "revenue": revenue,
        "fetched_at": fetched_at,
    }


@dataclass(frozen=True)
class LegacyFilm:
    legacy_index: int
    imdb_id: str | None  # None when the legacy row says "Not found"
    title: str | None
    year: int | None
    liked: bool
    watched_on: date | None
    comment: str | None


def legacy_films(rows: list[dict[str, Any]]) -> list[LegacyFilm]:
    """Normalise legacy parquet rows. ``omdb_id`` is really an IMDb ID."""
    films = []
    for r in rows:
        raw_id = (r.get("omdb_id") or "").strip()
        comment = (r.get("comment") or "").strip() or None
        films.append(
            LegacyFilm(
                legacy_index=int(r["index"]),
                imdb_id=raw_id if raw_id.startswith("tt") else None,
                title=r.get("title"),
                year=r.get("year"),
                liked=bool(r.get("liked")),
                watched_on=r.get("viewed"),
                comment=comment,
            )
        )
    return films


@dataclass(frozen=True)
class Fix:
    """A manual resolution for a legacy row: a TMDB id, an IMDb id, or skip."""

    tmdb_id: int | None = None
    imdb_id: str | None = None
    skip: bool = False


def read_fixes(path: Path) -> dict[int, Fix]:
    """Read ``legacy_index,tmdb_id,imdb_id,note`` rows. ``tmdb_id`` may be ``skip``."""
    if not path.exists():
        return {}
    fixes: dict[int, Fix] = {}
    with path.open(newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(line for line in fh if not line.lstrip().startswith("#")):
            index = (row.get("legacy_index") or "").strip()
            if not index:
                continue
            tmdb = (row.get("tmdb_id") or "").strip()
            imdb = (row.get("imdb_id") or "").strip()
            if tmdb.lower() == "skip":
                fixes[int(index)] = Fix(skip=True)
            elif tmdb:
                fixes[int(index)] = Fix(tmdb_id=int(tmdb))
            elif imdb:
                fixes[int(index)] = Fix(imdb_id=imdb)
    return fixes


def user_film_row(film: LegacyFilm, tmdb_id: int, user_id: str) -> dict[str, Any]:
    created = synthetic_created_at(film.legacy_index)
    return {
        "user_id": user_id,
        "tmdb_id": tmdb_id,
        "status": "watched",
        "liked": film.liked,
        "watched_on": film.watched_on,
        "comment": film.comment,
        "created_at": created,
        "updated_at": created,
    }
