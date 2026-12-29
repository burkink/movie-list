"""The whole build against a small stand-in for Wikidata, Wikipedia and the site."""

import json
import re
import sqlite3
from datetime import UTC, datetime
from urllib.parse import parse_qs

import httpx
import pytest
import tiny_index
from plot_search.build import catalogue
from plot_search.build.fetch import Cache, Fetcher
from plot_search.build.rules import Candidate
from plot_search.build.sources import Wikidata, Wikipedia, watched_tmdb_ids

LONG = "word " * 120 + "end."
# item: (article, TMDB ID, countries, languages, Wikipedia languages, plot or None)
FILMS = {
    "Q1": ("Heat (1995 film)", "949", ["Q30"], ["Q1860"], 50, LONG),
    "Q2": ("Heat (1986 film)", "2", ["Q30"], ["Q1860"], 11, LONG),
    "Q3": ("Old Indian film", "3", ["Q129286"], ["Q1568"], 12, LONG),  # British India
    "Q4": ("City of God (2002 film)", "598", ["Q155", "Q142"], ["Q5146"], 60, LONG),
    "Q5": ("The Great Wall (film)", "5", ["Q148", "Q30"], ["Q1860", "Q7850"], 45, LONG),
    "Q6": ("Known only in English", "6", ["Q30"], ["Q1860"], 2, LONG),
    "Q7": ("Watched and little known", "7", ["Q30"], ["Q1860"], 2, LONG),
    "Q8": ("No plot", "8", ["Q30"], ["Q1860"], 20, None),
    "Q9": ("Short plot", "9", ["Q30"], ["Q1860"], 20, "He leaves."),
    "Q10": ("Watched, from India", "10", ["Q668"], ["Q1568"], 30, LONG),
}
NAMES = {
    "Q30": {"iso": "US", "label": "United States"},
    "Q148": {"iso": "CN", "label": "China"},
    "Q142": {"iso": "FR", "label": "France"},
    "Q155": {"iso": "BR", "label": "Brazil"},
    "Q668": {"iso": "IN", "label": "India"},
    "Q1860": {"lang": "en", "label": "English"},
    "Q7850": {"lang": "zh", "label": "Chinese"},
    "Q1568": {"lang": "hi", "label": "Hindi"},
    "Q5146": {"lang": "pt", "label": "Portuguese"},
    "Q959790": {"label": "crime film"},
    "Q11424": {"label": "film"},
    "Q202866": {"label": "animated film"},
}
ENTITY = "http://www.wikidata.org/entity/"


def wikidata_rows(query):
    asked = re.findall(r"wd:(Q\d+)", query)
    if "wikibase:sitelinks" in query:
        counts = {int(n) for n in re.search(r"\?s \{ ([\d ]+) \}", query)[1].split()}
        return [{"f": ENTITY + i, "name": f[0]} for i, f in FILMS.items() if f[4] in counts]
    if "wdt:P297" in query:
        return [{"f": ENTITY + i, **NAMES[i]} for i in asked if i in NAMES]
    if "VALUES ?p" in query:
        rows = []
        for i in asked:
            _, tmdb, countries, languages, _, _ = FILMS[i]
            facts = {"P4947": [tmdb], "P345": [f"tt000{tmdb}"], "P495": countries, "P364": languages}
            facts |= {
                "P136": ["Q959790"],
                "P31": ["Q11424", "Q202866"],
                "P577": ["1996-02-01T00:00:00Z", "1995-12-15T00:00:00Z"],
            }
            rows += [
                {
                    "f": ENTITY + i,
                    "p": f"http://www.wikidata.org/prop/direct/{p}",
                    "v": ENTITY + v if v[0] == "Q" else v,
                }
                for p, values in facts.items()
                for v in values
            ]
        return rows
    if "isPartOf ?w" in query:
        sites = [(i, f"https://l{n}.wikipedia.org/") for i in asked for n in range(FILMS[i][4])]
        return [{"f": ENTITY + i, "w": w} for i, w in [*sites, *((i, "https://en.wikiquote.org/") for i in asked)]]
    tmdb_ids = re.findall(r'"(\d+)"', query)
    return [{"f": ENTITY + i, "name": f[0]} for i, f in FILMS.items() if f[1] in tmdb_ids]


class Internet:
    def __init__(self):
        self.requests = []
        self.asked = []

    def __call__(self, request):
        form = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
        self.requests.append(request.url.host)
        if request.url.host == "query.wikidata.org":
            rows = [{k: {"value": v} for k, v in row.items()} for row in wikidata_rows(form["query"])]
            return httpx.Response(200, json={"results": {"bindings": rows}})
        if request.url.host == "en.wikipedia.org":
            return self.wikipedia(form)
        if request.url.params.get("cursor") == "next":
            return httpx.Response(200, json={"items": [{"tmdbId": 10}, {"tmdbId": 404}], "nextCursor": None})
        return httpx.Response(200, json={"items": [{"tmdbId": 949}, {"tmdbId": 7}], "nextCursor": "next"})

    def wikipedia(self, form):
        """Answers in two parts, as Wikipedia does when the articles are long."""
        titles = form["titles"].split("|")
        self.asked += titles
        second = "rvcontinue" in form
        pages = []
        for n, title in enumerate(titles):
            plot = next(f[5] for f in FILMS.values() if f[0] == title)
            source = "Intro" + (f"\n== Plot ==\n{plot}\n== Cast ==\n" if plot else "")
            source += "[[Category:1995 films]][[Category:American heist films| Heat]]"
            revision = {"revid": 100 + n, "slots": {"main": {"content": source}}}
            pages.append({"title": title} | ({"revisions": [revision]} if (n % 2 == 1) == second else {}))
        more = {} if second else {"continue": {"rvcontinue": "1|2", "continue": "||"}}
        return httpx.Response(200, json={"query": {"pages": pages}, **more})


@pytest.fixture
def run(tmp_path):
    internet = Internet()

    def build(known=catalogue.NOTHING_KNOWN):
        cache = Cache(tmp_path / "cache.sqlite", max_age_s=3600)
        fetcher = Fetcher(httpx.Client(transport=httpx.MockTransport(internet)), pause_s=0, sleep=lambda s: None)
        quiet = [].append
        watched = watched_tmdb_ids(fetcher, "https://site.test/")
        result = catalogue.build(
            Wikidata(fetcher, cache, quiet),
            Wikipedia(fetcher, cache, quiet),
            watched,
            quiet,
            datetime(2026, 1, 1, tzinfo=UTC),
            known,
        )
        cache.close()
        return result

    build.internet = internet
    return build


def test_build_keeps_the_right_films(run):
    films = run()
    rows, report = films.rows, films.report
    assert films.without_plot == [8, 9]
    assert [row["tmdb_id"] for row in rows] == [2, 5, 7, 949]
    assert report["films"] == 4
    assert {reason: n for reason, n in report["removed"].items() if n} == {
        "only excluded countries": 2,
        "excluded country, not in English": 1,
        "no plot section": 1,
        "plot too short": 1,
    }
    assert report["watched"] == {
        "total": 4,
        "in_catalogue": 2,
        "not_found": [404],
        "removed": ["Watched, from India: only excluded countries"],
    }


def test_a_row_has_everything_the_index_needs(run):
    row = next(row for row in run().rows if row["tmdb_id"] == 949)
    assert row.pop("revision") >= 100
    assert row == {
        "tmdb_id": 949,
        "imdb_id": "tt000949",
        "title": "Heat",
        "year": 1995,
        "genres": ("animated film", "crime film"),
        "countries": ("US",),
        "languages": ("en",),
        "wikipedia_languages": 50,  # Wikiquote isn't counted
        "article": "Heat (1995 film)",
        "categories": ["1995 films", "American heist films"],
        "plot": LONG,
    }


def test_a_second_run_reads_nothing_again(run):
    first = run()
    run.internet.requests.clear()
    second = run()
    assert second == first
    assert set(run.internet.requests) == {"site.test"}


def test_only_films_the_index_does_not_have_are_read(run):
    # 5 has another TMDB ID on Wikidata by now, and 1234 is gone from Wikidata.
    known = catalogue.Known(
        frozenset({949, 55, 1234}), frozenset({"Heat (1995 film)", "The Great Wall (film)", "Gone (film)"})
    )
    films = run(known)
    report = films.report
    assert [row["tmdb_id"] for row in films.rows] == [2, 7]
    assert films.languages == {949: 50}
    assert (report["films"], report["already_in_index"]) == (2, 3)
    assert report["watched"]["in_catalogue"] == 2
    assert report["watched"]["not_found"] == [404]


def test_knows_the_films_of_an_index(tmp_path):
    known = catalogue.known_films(tiny_index.build(tmp_path, tiny_index.WordEmbedder()))
    assert known.tmdb_ids == {1, 2, 3, 4, 5}
    assert "Bankraub (1972 film)" in known.articles
    assert known.without_plot == {70, 80}


def test_an_index_without_the_list_of_plotless_films_works(tmp_path):
    folder = tiny_index.build(tmp_path, tiny_index.WordEmbedder())
    with sqlite3.connect(folder / "plots.sqlite") as db:
        db.execute("DROP TABLE without_plot")
    assert catalogue.known_films(folder).without_plot == frozenset()


def test_old_films_without_a_plot_are_not_read_again(run, monkeypatch):
    known = catalogue.Known(without_plot=frozenset({8, 9}))
    monkeypatch.setattr(run.internet, "asked", [])
    films = run(known)  # all films are from 1995
    assert not {"No plot", "Short plot"} & set(run.internet.asked)
    assert films.without_plot == [8, 9]  # still on the list
    assert films.report["no_plot_before_and_not_read_again"] == 2
    assert [row["tmdb_id"] for row in films.rows] == [2, 5, 7, 949]


@pytest.mark.parametrize(
    ("tmdb_id", "year", "settled"),
    [(8, 2022, True), (8, 2023, False), (8, 2027, False), (8, None, False), (7, 1950, False)],
)
def test_recent_films_are_asked_for_again(tmdb_id, year, settled):
    film = Candidate("Q1", "A film", tmdb_id, "tt1", year, (), (), (), 20)
    assert catalogue.Known(without_plot=frozenset({8})).is_settled(film, 2026) is settled


def test_write_replaces_the_files_whole(tmp_path):
    catalogue.write(tmp_path, catalogue.Catalogue([{"title": "Amélie"}, {"title": "Heat"}], {"films": 2}, {}, []))
    catalogue.write(tmp_path, catalogue.Catalogue([{"title": "Heat"}], {"films": 1}, {}, []))
    lines = (tmp_path / "catalogue.jsonl").read_text(encoding="utf-8").splitlines()
    assert [json.loads(line) for line in lines] == [{"title": "Heat"}]
    assert json.loads((tmp_path / "catalogue.json").read_text())["films"] == 1
    assert sorted(p.name for p in tmp_path.iterdir()) == [
        "catalogue.json",
        "catalogue.jsonl",
        "languages.json",
        "without_plot.json",
    ]
