"""HTTP for the catalogue build: polite pacing, retries, and a cache on disk so a stopped run can go on."""

from __future__ import annotations

import json
import sqlite3
import time
import zlib
from collections.abc import Callable
from pathlib import Path
from threading import Lock
from typing import Any

import httpx

# Generic on purpose: no names, addresses or links to a person.
USER_AGENT = "plot-search-catalogue/0.1"
ATTEMPTS = 6
MAX_WAIT_S = 120.0


class FetchError(RuntimeError):
    pass


class Cache:
    """A key → JSON store in one SQLite file. Entries older than `max_age_s` count as missing."""

    def __init__(self, path: Path, max_age_s: float, clock: Callable[[], float] = time.time) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.execute("create table if not exists entries (key text primary key, value blob, fetched_at real)")
        self._lock = Lock()
        self._max_age_s = max_age_s
        self._clock = clock

    def get(self, key: str) -> Any | None:
        with self._lock:
            row = self._db.execute(
                "select value from entries where key = ? and fetched_at >= ?", (key, self._clock() - self._max_age_s)
            ).fetchone()
        return json.loads(zlib.decompress(row[0])) if row else None

    def put_many(self, entries: dict[str, Any]) -> None:
        now = self._clock()
        rows = [(key, zlib.compress(json.dumps(value).encode()), now) for key, value in entries.items()]
        with self._lock, self._db:
            self._db.executemany("insert or replace into entries values (?, ?, ?)", rows)

    def close(self) -> None:
        self._db.close()


class Fetcher:
    """Requests to one site: at least `pause_s` between the end of one and the start of the next, per caller."""

    def __init__(
        self,
        client: httpx.Client,
        pause_s: float,
        log: Callable[[str], None] = lambda message: None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._client = client
        self._pause_s = pause_s
        self._log = log
        self._sleep = sleep

    def json(self, method: str, url: str, **kwargs: Any) -> Any:
        """
        The JSON answer. Retried when the site is busy or refuses for now ("429 Too Many Requests"), waiting as long as
        it asks. An answer cut off halfway isn't valid JSON, so it is retried too.
        """
        problem = ""
        for attempt in range(ATTEMPTS):
            wait = min(5.0 * 2**attempt, MAX_WAIT_S)
            try:
                response = self._client.request(method, url, **kwargs)
                if response.status_code == 429 or response.status_code >= 500:
                    problem = f"answered {response.status_code}"
                    wait = _retry_after(response, wait)
                elif response.status_code != 200:
                    raise FetchError(f"{url} answered {response.status_code}: {response.text[:200]}")
                else:
                    body = response.json()
                    busy = isinstance(body, dict) and body.get("error", {}).get("code") in ("maxlag", "ratelimited")
                    if not busy:
                        self._sleep(self._pause_s)
                        return body
                    problem = "is busy"
                    wait = _retry_after(response, wait)
            except (httpx.TransportError, json.JSONDecodeError) as error:
                problem = f"failed ({type(error).__name__})"
            if attempt < ATTEMPTS - 1:
                self._log(f"  {httpx.URL(url).host} {problem}, waiting {wait:.0f} s")
                self._sleep(wait)
        raise FetchError(f"{url} {problem} {ATTEMPTS} times")


def _retry_after(response: httpx.Response, default: float) -> float:
    value = response.headers.get("retry-after", "")
    return min(max(float(value), 1.0), MAX_WAIT_S) if value.isdigit() else default


def new_client() -> httpx.Client:
    return httpx.Client(headers={"user-agent": USER_AGENT}, timeout=65.0, follow_redirects=True)
