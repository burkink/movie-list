import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";

const fetchPlotIndexVersion = vi.fn();
vi.mock("@/lib/plot-api", () => ({ fetchPlotIndexVersion }));

const { fetchOutdatedIndex, indexBuiltAt, startPlotIndexBuild } = await import("./plot-index");

const TOKEN = "test-token-0123456789";
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  vi.stubEnv("GITHUB_WORKFLOW_TOKEN", TOKEN);
  fetchPlotIndexVersion.mockReset();
});

describe("startPlotIndexBuild", () => {
  it("starts the workflow on main", async () => {
    fetchMock.mockResolvedValue(Response.json({ workflow_run_id: 1 }));
    expect(await startPlotIndexBuild()).toBeNull();
    const [url, init] = fetchMock.mock.lastCall!;
    expect(url).toBe("https://api.github.com/repos/burkink/movie-list/actions/workflows/build-plot-index.yml/dispatches");
    expect(init.method).toBe("POST");
    expect(init.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(init.body)).toEqual({ ref: "main" });
  });

  it("says why it didn't start, without the token", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect(await startPlotIndexBuild()).toMatch(/401.*expired/);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect(await startPlotIndexBuild()).toBe("GitHub answered 403");
    fetchMock.mockRejectedValueOnce(new TypeError(`fetch failed ${TOKEN}`));
    expect(await startPlotIndexBuild()).toBe("GitHub didn't answer (TypeError)");
  });

  it("doesn't call GitHub without a token", async () => {
    vi.stubEnv("GITHUB_WORKFLOW_TOKEN", "");
    expect(await startPlotIndexBuild()).toMatch(/not set/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it("reads the build time from an index version", () => {
  expect(indexBuiltAt("2026-12-29-0813-bge-small-en-v1.5")?.toISOString()).toBe("2026-12-29T08:13:00.000Z");
  for (const version of ["e2e", "", "2026-12-25-bge-small-en-v1.5", "2026-13-40-9999-x"]) {
    expect(indexBuiltAt(version)).toBeNull();
  }
});

describe("fetchOutdatedIndex", () => {
  const pg = new PGlite();
  const db = drizzle(pg, { schema });
  const OLD = "2027-01-01-0330-bge-small-en-v1.5";
  const NEW = "2027-02-01-0330-bge-small-en-v1.5";
  const at = (iso: string) => fetchOutdatedIndex(db, Date.parse(iso));
  const prepared = (description: string, version: string, day: string) =>
    pg.query("insert into plot_examples values ($1, $2, $3, '[]', '[]')", [description, version, day]);

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: "./drizzle" });
  });
  afterAll(async () => {
    await pg.close();
  });
  beforeEach(async () => {
    await pg.exec("delete from plot_examples");
  });

  it("needs no API while the examples come from a recent index", async () => {
    await prepared("a", OLD, "2027-01-02");
    await prepared("b", NEW, "2027-02-02");
    expect(await at("2027-03-01T00:00:00Z")).toBeNull();
    expect(fetchPlotIndexVersion).not.toHaveBeenCalled();
  });

  it("reports an index over 6 weeks old", async () => {
    await prepared("a", OLD, "2027-01-02");
    fetchPlotIndexVersion.mockResolvedValue(OLD);
    expect(await at("2027-02-12T03:30:00Z")).toBeNull(); // exactly 6 weeks
    expect(await at("2027-02-12T03:31:00Z")).toBe("2027-01-01T03:30:00.000Z");
  });

  it("asks the API before it reports, because the examples can be behind", async () => {
    await prepared("a", OLD, "2027-01-02");
    fetchPlotIndexVersion.mockResolvedValue(NEW);
    expect(await at("2027-02-20T00:00:00Z")).toBeNull();
  });

  it("works without examples and with a version it can't read", async () => {
    fetchPlotIndexVersion.mockResolvedValue(OLD);
    expect(await at("2027-03-01T00:00:00Z")).toBe("2027-01-01T03:30:00.000Z");
    fetchPlotIndexVersion.mockResolvedValue("e2e");
    expect(await at("2027-03-01T00:00:00Z")).toBeNull();
  });
});
