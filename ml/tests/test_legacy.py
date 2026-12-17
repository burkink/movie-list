from datetime import UTC, date, datetime

from movie_recs.legacy import (
    Fix,
    film_row,
    legacy_films,
    pick_trailer_key,
    read_fixes,
    synthetic_created_at,
    user_film_row,
)

FETCHED = datetime(2026, 12, 17, tzinfo=UTC)

DETAILS = {
    "id": 77338,
    "imdb_id": "tt1675434",
    "title": "The Intouchables",
    "original_title": "Intouchables",
    "release_date": "2011-11-02",
    "overview": "A true story.",
    "poster_path": "/poster.jpg",
    "genres": [{"id": 18, "name": "Drama"}, {"id": 35, "name": "Comedy"}],
    "production_countries": [{"iso_3166_1": "FR", "name": "France"}],
    "spoken_languages": [{"english_name": "French"}, {"english_name": "English"}],
    "runtime": 113,
    "vote_average": 8.3,
    "revenue": 0,
    "credits": {
        "cast": [{"name": f"Actor {i}", "order": i} for i in range(12, 0, -1)],
        "crew": [
            {"name": "Olivier Nakache", "job": "Director", "department": "Directing"},
            {"name": "Éric Toledano", "job": "Director", "department": "Directing"},
            {"name": "Olivier Nakache", "job": "Screenplay", "department": "Writing"},
            {"name": "Philippe Pozzo di Borgo", "job": "Novel", "department": "Writing"},
            {"name": "Someone", "job": "Editor", "department": "Editing"},
        ],
    },
    "videos": {
        "results": [
            {"site": "YouTube", "key": "teaser", "type": "Teaser", "official": True},
            {"site": "YouTube", "key": "fan", "type": "Trailer", "official": False},
            {"site": "YouTube", "key": "official", "type": "Trailer", "official": True},
            {"site": "Vimeo", "key": "vimeo", "type": "Trailer", "official": True},
        ]
    },
}


def test_film_row_maps_tmdb_details():
    row = film_row(DETAILS, FETCHED)
    assert row["tmdb_id"] == 77338
    assert row["year"] == 2011
    assert row["release_date"] == date(2011, 11, 2)
    assert row["genres"] == ["Drama", "Comedy"]
    assert row["directors"] == ["Olivier Nakache", "Éric Toledano"]
    assert row["writers"] == ["Olivier Nakache", "Philippe Pozzo di Borgo"]
    assert row["top_cast"] == [f"Actor {i}" for i in range(1, 11)]
    assert row["countries"] == ["France"]
    assert row["languages"] == ["French", "English"]
    assert row["trailer_key"] == "official"
    assert row["revenue"] is None  # TMDB's 0 means unknown
    assert row["fetched_at"] == FETCHED


def test_film_row_tolerates_missing_fields():
    row = film_row({"id": 1, "title": "Bare"}, FETCHED)
    assert row["year"] is None and row["release_date"] is None
    assert row["genres"] == [] and row["top_cast"] == []
    assert row["trailer_key"] is None and row["runtime"] is None


def test_pick_trailer_key_falls_back_to_teaser():
    assert pick_trailer_key([{"site": "YouTube", "key": "t", "type": "Teaser"}]) == "t"
    assert pick_trailer_key([{"site": "YouTube", "key": "c", "type": "Clip"}]) is None
    assert pick_trailer_key(None) is None


def test_synthetic_created_at_keeps_legacy_order():
    assert synthetic_created_at(1) < synthetic_created_at(2) < synthetic_created_at(700)
    assert synthetic_created_at(700) < datetime(2021, 1, 1, tzinfo=UTC)


def test_legacy_films_normalises_rows():
    films = legacy_films(
        [
            {"index": 5, "omdb_id": "tt0120689", "title": "The Green Mile", "year": 1999, "liked": True,
             "viewed": None, "comment": "  "},
            {"index": 199, "omdb_id": "Not found", "title": None, "year": None, "liked": False,
             "viewed": date(2025, 5, 1), "comment": "Great"},
        ]
    )  # fmt: skip
    assert films[0].imdb_id == "tt0120689" and films[0].comment is None
    assert films[1].imdb_id is None and films[1].watched_on == date(2025, 5, 1) and films[1].comment == "Great"


def test_user_film_row_carries_verdict_and_synthetic_times():
    (film,) = legacy_films(
        [{"index": 3, "omdb_id": "tt1", "title": "X", "year": 2000, "liked": True, "viewed": None, "comment": "c"}]
    )
    row = user_film_row(film, 42, "74071301")
    assert row["status"] == "watched" and row["liked"] is True and row["comment"] == "c"
    assert row["created_at"] == row["updated_at"] == synthetic_created_at(3)
    assert row["watched_on"] is None


def test_read_fixes(tmp_path):
    path = tmp_path / "fixes.csv"
    path.write_text(
        "# comment line\nlegacy_index,tmdb_id,imdb_id,note\n199,603,,The Matrix\n361,,tt0133093,\n455,skip,,\n497,,,\n"
    )
    assert read_fixes(path) == {199: Fix(tmdb_id=603), 361: Fix(imdb_id="tt0133093"), 455: Fix(skip=True)}
    assert read_fixes(tmp_path / "missing.csv") == {}
