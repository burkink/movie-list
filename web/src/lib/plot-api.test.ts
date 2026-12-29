import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchPlotIndexVersion, PLOT_API_TIMEOUT_MS, PlotApiError, requestCandidates } from "./plot-api";
import type { PlotSearchInput } from "./plot-search";

const SECRET = "s3cret-value";
const input: PlotSearchInput = { description: "my very private wish", decade: 1990, genre: null, language: "en", hiddenGems: true };
const candidate = {
  tmdb_id: 137,
  title: "Groundhog Day",
  year: 1993,
  plot: "The whole plot.",
  passage: "Phil wakes up on the same day.",
  article_url: "https://en.wikipedia.org/wiki/Groundhog_Day_(film)",
  score: 0.9,
};

const fetchMock = vi.fn();
let log = vi.spyOn(console, "error");

async function failure() {
  const error = await requestCandidates(input).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(PlotApiError);
  return (error as Error).message;
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("REC_API_URL", "https://api.example.test/");
  vi.stubEnv("REC_API_SECRET", SECRET);
  fetchMock.mockReset().mockResolvedValue(Response.json({ plot_index_version: "v", candidates: [candidate] }));
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  const logged = JSON.stringify(log.mock.calls.flat().map(String));
  for (const secret of [SECRET, input.description, candidate.passage, candidate.plot]) expect(logged).not.toContain(secret);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("requestCandidates", () => {
  it("posts the search with the secret and keeps only what the page needs", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    expect(await requestCandidates(input, [5])).toEqual([
      {
        tmdbId: 137,
        title: "Groundhog Day",
        year: 1993,
        plot: candidate.plot,
        passage: candidate.passage,
        articleUrl: candidate.article_url,
      },
    ]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.example.test/v1/plot-search");
    expect(init).toMatchObject({ method: "POST", headers: { authorization: `Bearer ${SECRET}` } });
    expect(JSON.parse(init.body)).toEqual({
      description: input.description,
      decade: 1990,
      genre: null,
      language: "en",
      hidden_gems: true,
      exclude_tmdb_ids: [5],
    });
    expect(timeout).toHaveBeenCalledWith(PLOT_API_TIMEOUT_MS);
  });

  it("explains a missing setup without calling anything", async () => {
    vi.stubEnv("REC_API_SECRET", "");
    expect(await failure()).toBe("the search service isn't set up yet");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tells a timeout from an unreachable service, without logging the search", async () => {
    fetchMock.mockRejectedValue(new DOMException(`timeout for ${input.description}`, "TimeoutError"));
    expect(await failure()).toBe("the search service took too long");
    fetchMock.mockRejectedValue(new TypeError(`fetch failed for ${input.description}`));
    expect(await failure()).toBe("the search service didn't answer");
    expect(log).toHaveBeenCalledTimes(2);
  });

  it.each([
    [401, "the search service failed"],
    [422, "the search service failed"],
    [500, "the search service failed"],
    [503, "the search service isn't ready yet"],
  ])("explains a %i without logging the answer", async (status, message) => {
    fetchMock.mockResolvedValue(new Response(input.description, { status }));
    expect(await failure()).toBe(message);
    expect(log).toHaveBeenCalledOnce();
  });

  it.each([
    [null],
    [{}],
    [{ candidates: [{ ...candidate, tmdb_id: "137" }] }],
    [{ candidates: [{ ...candidate, passage: null }] }],
    [{ candidates: [{ ...candidate, article_url: "javascript:alert(1)" }] }],
  ])("refuses an answer of the wrong shape: %j", async (body) => {
    fetchMock.mockResolvedValue(Response.json(body));
    expect(await failure()).toBe("the search service failed");
  });
});

describe("fetchPlotIndexVersion", () => {
  it("reads the live index's version, without the secret", async () => {
    fetchMock.mockResolvedValue(Response.json({ status: "ok", plot_index_version: "2026-12-27" }));
    expect(await fetchPlotIndexVersion()).toBe("2026-12-27");
    const [url, init] = fetchMock.mock.lastCall!;
    expect(String(url)).toBe("https://api.example.test/health");
    expect(JSON.stringify(init)).not.toContain(SECRET);
  });

  it("fails when the API is down or has no index", async () => {
    for (const answer of [new Response(null, { status: 503 }), Response.json({ status: "ok" })]) {
      fetchMock.mockResolvedValue(answer);
      await expect(fetchPlotIndexVersion()).rejects.toThrow(PlotApiError);
    }
  });
});
