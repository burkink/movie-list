import { beforeEach, describe, expect, it, vi } from "vitest";

const startPlotIndexBuild = vi.fn();
vi.mock("@/lib/plot-index", () => ({ startPlotIndexBuild }));

const { GET } = await import("./route");

const SECRET = "test-cron-secret-0123456789";
const get = (authorization = `Bearer ${SECRET}`) =>
  GET(new Request("http://localhost/api/cron/build-plot-index", { headers: { authorization } }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  startPlotIndexBuild.mockReset().mockResolvedValue(null);
});

describe("GET /api/cron/build-plot-index", () => {
  it("refuses anyone without the secret", async () => {
    for (const sent of ["", SECRET, "Bearer wrong"]) expect((await get(sent)).status).toBe(401);
    expect(startPlotIndexBuild).not.toHaveBeenCalled();
  });

  it("starts the build", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ started: true });
  });

  it("answers 500 with the reason when the build doesn't start", async () => {
    startPlotIndexBuild.mockResolvedValue("GitHub answered 403");
    const res = await get();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ started: false, problem: "GitHub answered 403" });
  });
});
