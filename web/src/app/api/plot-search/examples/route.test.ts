import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchExample = vi.fn();
const fetchDismissedIds = vi.fn();
const isOwnerRequest = vi.fn();
vi.mock("@/db", () => ({ db: () => "database" }));
vi.mock("@/lib/plot-examples", () => ({ fetchExample }));
vi.mock("@/lib/dismissals", () => ({ fetchDismissedIds }));
vi.mock("@/lib/require-owner", () => ({ isOwnerRequest }));

const { GET } = await import("./route");

const get = (country = "US") =>
  GET(
    new Request("http://localhost/api/plot-search/examples?search=A+heist", { headers: { "x-vercel-ip-country": country } }),
  );

beforeEach(() => {
  vi.stubEnv("OWNER_GITHUB_ID", "1");
  vi.stubEnv("GEMINI_API_KEY", "key");
  vi.stubGlobal("fetch", vi.fn());
  fetchExample.mockReset().mockResolvedValue([{ tmdbId: 1 }, { tmdbId: 2 }]);
  fetchDismissedIds.mockReset().mockResolvedValue([2]);
  isOwnerRequest.mockReset().mockResolvedValue(false);
});

describe("GET /api/plot-search/examples", () => {
  it("gives everyone the stored films, without asking the API or Gemini", async () => {
    const res = await get();
    expect(await res.json()).toEqual([{ tmdbId: 1 }, { tmdbId: 2 }]);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchExample).toHaveBeenCalledWith("database", "1", "A heist", true);
    expect(fetchDismissedIds).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("leaves Gemini's reasons out where Gemini isn't used", async () => {
    for (const country of ["DE", "GB", ""]) {
      await get(country);
      expect(fetchExample).toHaveBeenLastCalledWith("database", "1", "A heist", false);
    }
  });

  it("hides what the Owner dismissed, from the Owner only", async () => {
    isOwnerRequest.mockResolvedValue(true);
    expect(await (await get()).json()).toEqual([{ tmdbId: 1 }]);
  });

  it("answers 404 for anything else, and 503 when the database fails", async () => {
    fetchExample.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchExample.mockRejectedValue(new Error("down"));
    expect((await get()).status).toBe(503);
    expect(log).toHaveBeenCalledOnce();
  });
});
