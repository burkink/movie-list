"""One-off import of the legacy Streamlit film list into Neon (spec §13).

Reads data/movies_df.parquet, resolves each IMDb ID to a TMDB film, and upserts
``films`` and ``user_films`` (status 'watched') for OWNER_GITHUB_ID. TMDB responses are
cached under ml/.cache/tmdb, so reruns make no network calls. Re-running is idempotent.

Usage (from the repo root):

    uv run --package movie-recs --extra migrate python ml/scripts/migrate_legacy.py --dry-run
    uv run --package movie-recs --extra migrate python ml/scripts/migrate_legacy.py
    uv run --package movie-recs --extra migrate python ml/scripts/migrate_legacy.py --database-url-env DATABASE_URL_PROD

Environment (read from web/.env.local and .env, never printed):
    DATABASE_URL (or the name given by --database-url-env), OWNER_GITHUB_ID,
    TMDB_API_TOKEN (v4 read token) or TMDB_API_KEY (v3 key).

Unmatched rows are printed as a manual-fix list. Resolve them in ml/scripts/legacy_fixes.csv
(legacy_index,tmdb_id,imdb_id,note; tmdb_id may be "skip") and run again.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import polars as pl
import psycopg
import requests
from dotenv import load_dotenv
from movie_recs.legacy import Fix, LegacyFilm, film_row, legacy_films, read_fixes, user_film_row

REPO = Path(__file__).resolve().parents[2]
PARQUET = REPO / "data" / "movies_df.parquet"
CACHE = REPO / "ml" / ".cache" / "tmdb"
FIXES = REPO / "ml" / "scripts" / "legacy_fixes.csv"
TMDB = "https://api.themoviedb.org/3"
REQUEST_GAP_S = 0.12  # stay well under TMDB's rate limit


class Tmdb:
    """Minimal TMDB client with an on-disk cache of raw responses."""

    def __init__(self) -> None:
        self.session = requests.Session()
        token = os.environ.get("TMDB_API_TOKEN")
        self.params: dict[str, str] = {}
        if token:
            self.session.headers["Authorization"] = f"Bearer {token}"
        elif key := os.environ.get("TMDB_API_KEY"):
            self.params["api_key"] = key
        else:
            sys.exit("Set TMDB_API_TOKEN or TMDB_API_KEY (in .env or web/.env.local).")
        self.calls = 0
        self._last = 0.0

    def get(self, kind: str, ident: str, path: str, params: dict[str, str]) -> tuple[dict[str, Any] | None, datetime]:
        """Return (response JSON or None for 404, when it was fetched)."""
        cached = CACHE / kind / f"{ident}.json"
        if cached.exists():
            entry = json.loads(cached.read_text())
            return entry["data"], datetime.fromisoformat(entry["fetched_at"])

        for attempt in range(5):
            wait = REQUEST_GAP_S - (time.monotonic() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            resp = self.session.get(f"{TMDB}{path}", params={**self.params, **params}, timeout=30)
            self.calls += 1
            if resp.status_code == 429:
                time.sleep(float(resp.headers.get("Retry-After", 2**attempt)))
                continue
            if resp.status_code == 404:
                data = None
                break
            resp.raise_for_status()
            data = resp.json()
            break
        else:
            raise RuntimeError(f"TMDB kept rate-limiting {path}")

        fetched_at = datetime.now(UTC)
        cached.parent.mkdir(parents=True, exist_ok=True)
        cached.write_text(json.dumps({"fetched_at": fetched_at.isoformat(), "data": data}))
        return data, fetched_at

    def find_imdb(self, imdb_id: str) -> int | None:
        data, _ = self.get("find", imdb_id, f"/find/{imdb_id}", {"external_source": "imdb_id"})
        results = (data or {}).get("movie_results") or []
        return results[0]["id"] if results else None

    def movie(self, tmdb_id: int) -> tuple[dict[str, Any] | None, datetime]:
        return self.get("movie", str(tmdb_id), f"/movie/{tmdb_id}", {"append_to_response": "credits,videos"})


@dataclass
class Unmatched:
    film: LegacyFilm
    reason: str


@dataclass
class Plan:
    films: dict[int, dict[str, Any]] = field(default_factory=dict)  # tmdb_id -> films row
    user_films: dict[int, dict[str, Any]] = field(default_factory=dict)  # tmdb_id -> user_films row
    unmatched: list[Unmatched] = field(default_factory=list)
    skipped: list[LegacyFilm] = field(default_factory=list)


def build_plan(films: list[LegacyFilm], fixes: dict[int, Fix], tmdb: Tmdb, user_id: str) -> Plan:
    plan = Plan()
    for i, film in enumerate(films, 1):
        fix = fixes.get(film.legacy_index)
        if fix and fix.skip:
            plan.skipped.append(film)
            continue
        imdb_id = (fix.imdb_id if fix else None) or film.imdb_id
        tmdb_id = fix.tmdb_id if fix and fix.tmdb_id else None
        if tmdb_id is None:
            if imdb_id is None:
                plan.unmatched.append(Unmatched(film, 'IMDb ID is "Not found"'))
                continue
            tmdb_id = tmdb.find_imdb(imdb_id)
            if tmdb_id is None:
                plan.unmatched.append(Unmatched(film, f"TMDB /find has no film for {imdb_id}"))
                continue

        details, fetched_at = tmdb.movie(tmdb_id)
        if details is None:
            plan.unmatched.append(Unmatched(film, f"TMDB has no film {tmdb_id}"))
            continue
        if tmdb_id in plan.user_films:
            other = plan.user_films[tmdb_id]
            plan.unmatched.append(
                Unmatched(film, f"same TMDB film {tmdb_id} as another row (created {other['created_at']})")
            )
            continue
        plan.films[tmdb_id] = film_row(details, fetched_at)
        plan.user_films[tmdb_id] = user_film_row(film, tmdb_id, user_id)
        if i % 100 == 0:
            print(f"  resolved {i}/{len(films)} ({tmdb.calls} TMDB calls so far)", flush=True)
    return plan


FILM_COLS = [
    "tmdb_id", "imdb_id", "title", "original_title", "year", "release_date", "overview", "poster_path",
    "trailer_key", "genres", "directors", "writers", "top_cast", "countries", "languages", "runtime",
    "vote_average", "revenue", "fetched_at",
]  # fmt: skip
USER_FILM_COLS = ["user_id", "tmdb_id", "status", "liked", "watched_on", "comment", "created_at", "updated_at"]


def _upsert_sql(table: str, cols: list[str], key: list[str]) -> str:
    updates = [c for c in cols if c not in key]
    names = ", ".join(cols)
    values = ", ".join(f"%({c})s" for c in cols)
    sets = ", ".join(f"{c} = excluded.{c}" for c in updates)
    # "is distinct from" keeps unchanged rows untouched, so a rerun reports 0 changes.
    changed = " or ".join(f"{table}.{c} is distinct from excluded.{c}" for c in updates)
    return f"insert into {table} ({names}) values ({values}) on conflict ({', '.join(key)}) do update set {sets} where {changed}"


def write(plan: Plan, database_url: str) -> tuple[int, int, int]:
    """Upsert in one transaction. Returns (films changed, watched changed, watched total)."""
    film_sql = _upsert_sql("films", FILM_COLS, ["tmdb_id"])
    uf_sql = _upsert_sql("user_films", USER_FILM_COLS, ["user_id", "tmdb_id"]).replace(
        "%(status)s", "%(status)s::film_status"
    )
    with psycopg.connect(database_url) as conn, conn.cursor() as cur:
        films_changed = 0
        for row in plan.films.values():
            cur.execute(film_sql, row)
            films_changed += cur.rowcount
        uf_changed = 0
        for row in plan.user_films.values():
            cur.execute(uf_sql, row)
            uf_changed += cur.rowcount
        user_id = next(iter(plan.user_films.values()))["user_id"] if plan.user_films else None
        cur.execute("select count(*) from user_films where user_id = %s and status = 'watched'", (user_id,))
        total = cur.fetchone()[0]
    return films_changed, uf_changed, total


def print_manual_fixes(plan: Plan, films: list[LegacyFilm]) -> None:
    if not plan.unmatched:
        print("\nNo rows need a manual fix.")
        return
    by_index = {f.legacy_index: f for f in films}

    def label(i: int) -> str:
        f = by_index.get(i)
        return f"{f.title} ({f.year})" if f and f.title else "?"

    print(f"\nManual-fix list ({len(plan.unmatched)} rows). Add them to {FIXES.relative_to(REPO)} and run again:")
    for u in plan.unmatched:
        f = u.film
        what = (
            f"{f.title} ({f.year})"
            if f.title
            else f"between {label(f.legacy_index - 1)} and {label(f.legacy_index + 1)}"
        )
        extras = ", liked" if f.liked else ""
        extras += ", has a comment" if f.comment else ""
        print(f"  - legacy_index {f.legacy_index}: {what}{extras}. {u.reason}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--database-url-env", default="DATABASE_URL", help="env var holding the Neon connection string")
    parser.add_argument("--dry-run", action="store_true", help="resolve and report, but write nothing")
    args = parser.parse_args()

    load_dotenv(REPO / "web" / ".env.local")
    load_dotenv(REPO / ".env")
    user_id = os.environ.get("OWNER_GITHUB_ID")
    if not user_id:
        sys.exit("Set OWNER_GITHUB_ID (web/.env.local).")

    films = legacy_films(pl.read_parquet(PARQUET).sort("index").to_dicts())
    fixes = read_fixes(FIXES)
    print(f"{len(films)} legacy rows, {len(fixes)} manual fixes from {FIXES.name if fixes else 'nowhere'}")

    tmdb = Tmdb()
    plan = build_plan(films, fixes, tmdb, user_id)
    print(f"Resolved {len(plan.user_films)} films ({tmdb.calls} TMDB calls, the rest from cache).")
    if plan.skipped:
        print(f"Skipped by the fixes file: {', '.join(str(f.legacy_index) for f in plan.skipped)}")
    print_manual_fixes(plan, films)

    if args.dry_run:
        print("\nDry run: nothing written.")
        return
    database_url = os.environ.get(args.database_url_env)
    if not database_url:
        sys.exit(f"Set {args.database_url_env}.")
    films_changed, uf_changed, total = write(plan, database_url)
    print(f"\nWrote {films_changed} film rows and {uf_changed} watched rows that were new or changed.")
    expected = len(films) - len(plan.unmatched) - len(plan.skipped)
    verdict = "OK" if total == expected else "MISMATCH"
    print(f"Count check: {total} watched films in the database; expected {expected}", end=" ")
    print(f"({len(films)} legacy - {len(plan.unmatched)} unmatched - {len(plan.skipped)} skipped): {verdict}")


if __name__ == "__main__":
    main()
