import { beforeEach, describe, expect, it, vi } from "vitest";

const refreshStaleFilms = vi.fn();
const revalidateTag = vi.fn();
const findFilmRow = vi.fn();

vi.mock("next/cache", () => ({ revalidateTag }));
vi.mock("@/db", () => ({ db: () => "database" }));
vi.mock("@/lib/film-freshness", () => ({ refreshStaleFilms }));
vi.mock("@/lib/tmdb", () => ({ findFilmRow }));

const { GET } = await import("./route");

const SECRET = "test-cron-secret-0123456789";
const get = (authorization?: string) =>
  GET(new Request("http://localhost/api/cron/refresh-films", { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.spyOn(console, "log").mockImplementation(() => {});
  revalidateTag.mockReset();
  refreshStaleFilms.mockReset().mockResolvedValue({ due: 2, updated: 2, gone: [], failed: 0 });
});

describe("GET /api/cron/refresh-films", () => {
  it("refuses anyone without the secret", async () => {
    for (const sent of [undefined, "", SECRET, "Bearer ", "Bearer wrong", `Bearer ${SECRET}x`]) {
      expect((await get(sent)).status).toBe(401);
    }
    expect(refreshStaleFilms).not.toHaveBeenCalled();
  });

  it("refuses everyone when CRON_SECRET isn't set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    for (const sent of [undefined, "Bearer ", "Bearer undefined"]) expect((await get(sent)).status).toBe(401);
    expect(refreshStaleFilms).not.toHaveBeenCalled();
  });

  it("refreshes, reports and marks the cached pages stale", async () => {
    const res = await get(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ due: 2, updated: 2, gone: [], failed: 0 });
    expect(refreshStaleFilms).toHaveBeenCalledWith("database", findFilmRow);
    expect(revalidateTag.mock.calls).toEqual([
      ["watched", "max"],
      ["stats", "max"],
      ["recs", "max"],
    ]);
  });

  it("leaves the cache alone when nothing changed, and answers 500 after failures", async () => {
    refreshStaleFilms.mockResolvedValue({ due: 0, updated: 0, gone: [], failed: 0 });
    expect((await get(`Bearer ${SECRET}`)).status).toBe(200);
    refreshStaleFilms.mockResolvedValue({ due: 9, updated: 0, gone: [], failed: 9 });
    expect((await get(`Bearer ${SECRET}`)).status).toBe(500);
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
