import httpx
import pytest
from plot_search.build.fetch import ATTEMPTS, Cache, Fetcher, FetchError, new_client


def fetcher(answers):
    """A Fetcher whose site gives these answers in turn, and the waits it made."""
    left = list(answers)
    waits = []

    def handle(request):
        answer = left.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    return Fetcher(httpx.Client(transport=httpx.MockTransport(handle)), 1.0, sleep=waits.append), waits


def test_waits_as_long_as_the_site_asks():
    f, waits = fetcher([httpx.Response(429, headers={"retry-after": "7"}), httpx.Response(200, json={"ok": 1})])
    assert f.json("GET", "https://x.test") == {"ok": 1}
    assert waits == [7.0, 1.0]


def test_retries_a_busy_site_a_dropped_connection_and_a_cut_off_answer():
    f, waits = fetcher(
        [
            httpx.Response(200, json={"error": {"code": "maxlag"}}, headers={"retry-after": "5"}),
            httpx.ReadTimeout("slow"),
            httpx.Response(200, text='{"results": [java.util.concurrent.TimeoutException'),
            httpx.Response(200, json={"ok": 1}),
        ]
    )
    assert f.json("GET", "https://x.test") == {"ok": 1}
    assert waits == [5.0, 10.0, 20.0, 1.0]


def test_gives_up_in_the_end():
    f, waits = fetcher([httpx.Response(503)] * ATTEMPTS)
    with pytest.raises(FetchError, match="answered 503"):
        f.json("GET", "https://x.test")
    assert len(waits) == ATTEMPTS - 1


def test_a_plain_refusal_is_not_retried():
    f, waits = fetcher([httpx.Response(400, text="bad query")])
    with pytest.raises(FetchError, match="bad query"):
        f.json("GET", "https://x.test")
    assert waits == []


def test_client_name_holds_no_personal_details():
    with new_client() as client:
        assert client.headers["user-agent"] == "plot-search-catalogue/0.1"


def test_cache_survives_a_restart_and_expires(tmp_path):
    now = [1000.0]
    path = tmp_path / "new" / "cache.sqlite"
    cache = Cache(path, max_age_s=60, clock=lambda: now[0])
    cache.put_many({"a": {"x": "é"}, "b": []})
    cache.close()

    cache = Cache(path, max_age_s=60, clock=lambda: now[0])
    assert cache.get("a") == {"x": "é"}
    assert cache.get("b") == []
    assert cache.get("c") is None
    now[0] += 61
    assert cache.get("a") is None
    cache.close()


def test_says_when_it_waits():
    said = []
    answers = [httpx.Response(429, headers={"retry-after": "7"}), httpx.Response(200, json={})]
    client = httpx.Client(transport=httpx.MockTransport(lambda request: answers.pop(0)))
    Fetcher(client, 0, said.append, sleep=lambda s: None).json("GET", "https://x.test/page?q=1")
    assert said == ["  x.test answered 429, waiting 7 s"]
