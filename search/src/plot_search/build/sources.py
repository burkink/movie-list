"""Where the catalogue's data comes from: Wikidata, English Wikipedia and the site's public Watched list."""

from __future__ import annotations

import hashlib
import re
from collections import defaultdict
from collections.abc import Callable, Iterable, Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from plot_search.build.fetch import Cache, Fetcher, FetchError
from plot_search.build.rules import Candidate
from plot_search.build.settings import FORMER_COUNTRIES, MIN_WIKIPEDIA_LANGUAGES
from plot_search.build.wikitext import extract_categories, extract_plot

WIKIDATA = "https://query.wikidata.org/sparql"
WIKIPEDIA = "https://en.wikipedia.org/w/api.php"
ENTITY = "http://www.wikidata.org/entity/"

# Each query starts from a small set and joins in the written order. Left to itself, Wikidata picks slow plans.
AS_WRITTEN = 'hint:Query hint:optimizer "None".'
ARTICLE = "?a schema:about ?f. ?a schema:isPartOf <https://en.wikipedia.org/>. ?a schema:name ?name."
FILMS_BY_SITELINKS = f"""SELECT DISTINCT ?f ?name WHERE {{{{ {AS_WRITTEN} VALUES ?s {{{{ {{values}} }}}}
 ?f wikibase:sitelinks ?s. ?f wdt:P4947 ?t. ?f wdt:P345 ?i. {ARTICLE} }}}}"""
FILMS_BY_TMDB_ID = f"""SELECT DISTINCT ?f ?name WHERE {{{{ {AS_WRITTEN} VALUES ?t {{{{ {{values}} }}}}
 ?f wdt:P4947 ?t. ?f wdt:P345 ?i. {ARTICLE} }}}}"""
FACTS = """SELECT ?f ?p ?v WHERE {{ VALUES ?f {{ {values} }}
 VALUES ?p {{ wdt:P4947 wdt:P345 wdt:P495 wdt:P364 wdt:P136 wdt:P31 wdt:P577 }} ?f ?p ?v. }}"""
SITES = f"""SELECT ?f ?w WHERE {{{{ {AS_WRITTEN} VALUES ?f {{{{ {{values}} }}}} ?a schema:about ?f. ?a schema:isPartOf ?w. }}}}"""
NAMES = """SELECT ?f ?iso ?lang ?label WHERE {{ VALUES ?f {{ {values} }}
 OPTIONAL {{ ?f wdt:P297 ?iso }} OPTIONAL {{ ?f wdt:P218 ?lang }}
 OPTIONAL {{ ?f rdfs:label ?label. FILTER(LANG(?label) = "en") }} }}"""

MOST_SITELINKS = 400  # no film comes close


def batches(values: Sequence[str], size: int) -> Iterator[Sequence[str]]:
    for start in range(0, len(values), size):
        yield values[start : start + size]


class Wikidata:
    def __init__(self, fetcher: Fetcher, cache: Cache, log: Callable[[str], None] = print, workers: int = 2) -> None:
        self._fetcher = fetcher
        self._cache = cache
        self._log = log
        self._workers = workers

    def _rows(self, query: str) -> list[dict[str, str]]:
        key = "wikidata:" + hashlib.sha256(query.encode()).hexdigest()
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        headers = {"accept": "application/sparql-results+json"}
        answer = self._fetcher.json("POST", WIKIDATA, data={"query": query}, headers=headers)
        rows = [{k: v["value"].removeprefix(ENTITY) for k, v in row.items()} for row in answer["results"]["bindings"]]
        self._cache.put_many({key: rows})
        return rows

    def _all(self, what: str, query: str, value_sets: Iterable[Sequence[str]]) -> list[dict[str, str]]:
        queries = [query.format(values=" ".join(values)) for values in value_sets]
        rows: list[dict[str, str]] = []
        with ThreadPoolExecutor(self._workers) as pool:
            for done, part in enumerate(pool.map(self._rows, queries), 1):
                rows += part
                if done % 20 == 0 or done == len(queries):
                    self._log(f"  {what}: {done} of {len(queries)} requests, {len(rows):,} rows")
        return rows

    def find_films(self) -> dict[str, str]:
        """Wikidata ID → English article, for films that may be in enough languages."""
        # Sitelinks also count sister sites such as Wikiquote, so this finds a few too many and never too few.
        counts = [str(n) for n in range(MIN_WIKIPEDIA_LANGUAGES, MOST_SITELINKS)]
        sets = [*batches(counts[:30], 1), *batches(counts[30:60], 5), *batches(counts[60:], 40)]
        return {r["f"]: r["name"] for r in self._all("films", FILMS_BY_SITELINKS, sets)}

    def find_by_tmdb_id(self, tmdb_ids: Iterable[int]) -> dict[str, str]:
        quoted = [f'"{i}"' for i in sorted(tmdb_ids)]
        return {r["f"]: r["name"] for r in self._all("Watched films", FILMS_BY_TMDB_ID, batches(quoted, 200))}

    def candidates(self, articles: dict[str, str]) -> list[Candidate]:
        ids = sorted(articles)
        items = [f"wd:{item}" for item in ids]
        facts: dict[str, dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))
        for row in self._all("facts", FACTS, batches(items, 250)):
            facts[row["f"]][row["p"].rsplit("/", 1)[1]].add(row["v"])
        languages: dict[str, set[str]] = defaultdict(set)
        for row in self._all("languages", SITES, batches(items, 250)):
            if row["w"].endswith(".wikipedia.org/"):
                languages[row["f"]].add(row["w"])
        names = self._names({v for f in facts.values() for p in ("P495", "P364", "P136", "P31") for v in f[p]})
        films = (_candidate(item, articles[item], facts[item], len(languages[item]), names) for item in ids)
        return [film for film in films if film]

    def _names(self, items: set[str]) -> dict[str, dict[str, str]]:
        named = [f"wd:{item}" for item in sorted(items) if re.fullmatch(r"Q\d+", item)]
        return {r["f"]: r for r in self._all("names", NAMES, batches(named, 250))}


def _candidate(
    item: str, article: str, facts: dict[str, set[str]], languages: int, names: dict[str, dict[str, str]]
) -> Candidate | None:
    tmdb_ids = sorted(int(v) for v in facts["P4947"] if v.isdigit() and int(v) > 0)
    imdb_ids = sorted(v for v in facts["P345"] if re.fullmatch(r"tt\d{1,10}", v))
    if not tmdb_ids or not imdb_ids:
        return None
    years = [int(v[:4]) for v in facts["P577"] if re.match(r"\d{4}-", v)]

    def named(prop: str, field: str) -> tuple[str, ...]:
        known = (names.get(v, {}) for v in facts[prop])
        return tuple(sorted({name for n in known if (name := n.get(field) or n.get("label"))}))

    countries = {FORMER_COUNTRIES[v] for v in facts["P495"] if v in FORMER_COUNTRIES}
    facts = {**facts, "P495": facts["P495"] - FORMER_COUNTRIES.keys()}
    return Candidate(
        item=item,
        article=article,
        tmdb_id=tmdb_ids[0],
        imdb_id=imdb_ids[0],
        year=min(years) if years else None,
        countries=tuple(sorted(countries | set(named("P495", "iso")))),
        languages=named("P364", "lang"),
        # Most animated films are only marked as such by their type (P31), not their genre.
        genres=tuple(sorted({*named("P136", "label"), *named("P31", "label")} - {"film"})),
        wikipedia_languages=languages,
    )


@dataclass(frozen=True)
class Article:
    revision: int
    plot: str
    categories: list[str]


class Wikipedia:
    """Reads articles 50 at a time, one request after another, as Wikipedia asks of automated clients."""

    BATCH = 50

    def __init__(self, fetcher: Fetcher, cache: Cache, log: Callable[[str], None] = print) -> None:
        self._fetcher = fetcher
        self._cache = cache
        self._log = log

    def articles(self, titles: Iterable[str]) -> dict[str, Article]:
        """Title → article. A title that is only a redirect has no plot: it may point at a book or a series."""
        found: dict[str, Article] = {}
        missing: list[str] = []
        for title in sorted(set(titles)):
            cached = self._cache.get(_article_key(title))
            if cached is None:
                missing.append(title)
            else:
                found[title] = _article(*cached)
        self._log(f"  plots: {len(found):,} from the last run, {len(missing):,} to read")
        for done, batch in enumerate(batches(missing, self.BATCH), 1):
            read = self._read(batch)
            # The whole source is kept, so a change to what is taken from it doesn't need another hour of reading.
            self._cache.put_many({_article_key(title): source for title, source in read.items()})
            found |= {title: _article(*source) for title, source in read.items()}
            if done % 20 == 0 or done * self.BATCH >= len(missing):
                self._log(f"  plots: read {min(done * self.BATCH, len(missing)):,} of {len(missing):,}")
        return found

    def _read(self, titles: Sequence[str]) -> dict[str, tuple[int, str]]:
        """Title → revision and source."""
        params = {
            "action": "query",
            "prop": "revisions",
            "rvprop": "ids|content",
            "rvslots": "main",
            "format": "json",
            "formatversion": "2",
            "maxlag": "5",
            "titles": "|".join(titles),
        }
        original = {title: title for title in titles}
        read: dict[str, tuple[int, str]] = {}
        more: dict[str, str] = {}
        while True:  # a very large answer comes in parts
            answer = self._fetcher.json("POST", WIKIPEDIA, data=params | more)
            if "query" not in answer:
                raise FetchError(f"Wikipedia refused a request: {answer.get('error')}")
            original |= {n["to"]: n["from"] for n in answer["query"].get("normalized", [])}
            for page in answer["query"]["pages"]:
                if page.get("revisions"):
                    revision = page["revisions"][0]
                    source = revision["slots"]["main"].get("content", "")
                    read[original[page["title"]]] = (revision["revid"], source)
            if "continue" not in answer:
                return read
            more = answer["continue"]


def _article(revision: int, source: str) -> Article:
    return Article(revision, extract_plot(source), extract_categories(source))


def _article_key(title: str) -> str:
    return f"article:{title}"


def watched_tmdb_ids(fetcher: Fetcher, site: str) -> frozenset[int]:
    """Every Watched film, from the list anyone can see on the site."""
    ids: set[int] = set()
    params: dict[str, str] = {}
    while True:
        page = fetcher.json("GET", f"{site.rstrip('/')}/api/watched", params=params)
        ids |= {int(film["tmdbId"]) for film in page["items"]}
        if not page["nextCursor"] or page["nextCursor"] == params.get("cursor"):
            return frozenset(ids)
        params = {"cursor": page["nextCursor"]}
