import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RecRequest } from "./for-you-refresh";
import { REC_API_TIMEOUT_MS, requestRecommendations } from "./rec-api";
import { RefreshError } from "./row-refresh";

const SECRET = "s3cret-value";
const request: RecRequest = {
  watched: [{ imdb_id: "tt0111161", liked: true }],
  exclude_tmdb_ids: [278],
  n: 12,
  pool_size: 100,
  temperature: 0.1,
};
const answer = { model_version: "ml-32m-test", matched_watched: 1, items: [{ tmdb_id: 13, imdb_id: "tt0109830", score: 0.83 }] };

const fetchMock = vi.fn();
let log = vi.spyOn(console, "error");

async function failure() {
  const error = await requestRecommendations(request).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(RefreshError);
  return (error as Error).message;
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("REC_API_URL", "https://api.example.test/");
  vi.stubEnv("REC_API_SECRET", SECRET);
  fetchMock.mockReset().mockResolvedValue(Response.json(answer));
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("requestRecommendations", () => {
  it("posts the request with the secret and returns the Films in order", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    expect(await requestRecommendations(request)).toEqual({
      modelVersion: "ml-32m-test",
      items: [{ tmdbId: 13, score: 0.83 }],
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.example.test/v1/recommendations");
    expect(init).toMatchObject({ method: "POST", headers: { authorization: `Bearer ${SECRET}` } });
    expect(JSON.parse(init.body)).toEqual(request);
    expect(timeout).toHaveBeenCalledWith(REC_API_TIMEOUT_MS);
    expect(REC_API_TIMEOUT_MS).toBe(60_000);
  });

  it("explains a missing setup without calling anything", async () => {
    vi.stubEnv("REC_API_URL", "");
    expect(await failure()).toBe("the recommendation service isn't set up yet");
    expect(log).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tells a timeout from an unreachable service", async () => {
    fetchMock.mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    expect(await failure()).toBe("the recommendation service took too long");
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await failure()).toBe("the recommendation service didn't answer");
  });

  it("really gives up on a service that never answers", async () => {
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("timeout", "TimeoutError")), 10);
      return controller.signal;
    });
    fetchMock.mockImplementation(
      (_url, { signal }: RequestInit) =>
        new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason))),
    );
    expect(await failure()).toBe("the recommendation service took too long");
  });

  it.each([
    [401, "the recommendation service refused this site's secret"],
    [422, "the recommendation service couldn't use your Watched films"],
    [500, "the recommendation service failed"],
    [503, "the recommendation service failed"],
  ])("explains a %i", async (status, reason) => {
    fetchMock.mockResolvedValue(new Response("no", { status }));
    expect(await failure()).toBe(reason);
    expect(log).toHaveBeenCalledOnce();
  });

  it.each([
    [{}],
    [{ model_version: "v", items: [{ tmdb_id: "13", score: 1 }] }],
    [{ model_version: "v", items: [{ tmdb_id: 13 }] }],
    [null],
  ])("refuses an answer of the wrong shape: %j", async (body) => {
    fetchMock.mockResolvedValue(Response.json(body));
    expect(await failure()).toBe("the recommendation service failed");
  });
});
