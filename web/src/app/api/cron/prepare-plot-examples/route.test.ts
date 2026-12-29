import { beforeEach, describe, expect, it, vi } from "vitest";

const prepareExamples = vi.fn();
const revalidateTag = vi.fn();
const findFilmRow = vi.fn();
vi.mock("next/cache", () => ({ revalidateTag }));
vi.mock("@/db", () => ({ db: () => "database" }));
vi.mock("@/lib/plot-examples", () => ({ prepareExamples }));
vi.mock("@/lib/tmdb", () => ({ findFilmRow }));

const { GET } = await import("./route");

const SECRET = "test-cron-secret-0123456789";
const get = (authorization = `Bearer ${SECRET}`) =>
  GET(new Request("http://localhost/api/cron/prepare-plot-examples", { headers: { authorization } }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("OWNER_GITHUB_ID", "1");
  vi.stubEnv("GEMINI_API_KEY", "key");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  revalidateTag.mockReset();
  prepareExamples.mockReset().mockResolvedValue({ plotIndexVersion: "v1", prepared: ["a"], failed: [], fetched: [7] });
});

describe("GET /api/cron/prepare-plot-examples", () => {
  it("refuses anyone without the secret", async () => {
    for (const sent of ["", SECRET, "Bearer wrong"]) expect((await get(sent)).status).toBe(401);
    expect(prepareExamples).not.toHaveBeenCalled();
  });

  it("prepares, reports and updates the film pages it filled", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ plotIndexVersion: "v1", prepared: ["a"], failed: [] });
    expect(prepareExamples).toHaveBeenCalledWith("database", "1", findFilmRow);
    expect(revalidateTag.mock.calls).toEqual([["film-7", { expire: 0 }]]);
  });

  it("answers 500 after failures", async () => {
    prepareExamples.mockResolvedValue({ plotIndexVersion: "v1", prepared: [], failed: ["a"], fetched: [] });
    expect((await get()).status).toBe(500);
  });

  it("doesn't start without a Gemini key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect((await get()).status).toBe(503);
    expect(prepareExamples).not.toHaveBeenCalled();
  });
});
