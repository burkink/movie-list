import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";
import { filmRow } from "@/lib/tmdb-map";

const fetchPlotIndexVersion = vi.fn();
const requestCandidates = vi.fn();
const pickFilms = vi.fn();
vi.mock("@/lib/plot-api", () => ({ fetchPlotIndexVersion, requestCandidates }));
vi.mock("@/lib/plot-gemini", () => ({ pickFilms }));

const { fetchExample, fetchReadyExamples, prepareExamples } = await import("./plot-examples");
const { descriptionLength, DESCRIPTION_MAX, PLOT_EXAMPLES } = await import("./plot-search");

const OWNER = "74071301";
const [FIRST, SECOND] = PLOT_EXAMPLES;
const pg = new PGlite();
const db = drizzle(pg, { schema });
const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);

/** The API finds these films; Gemini picks from the last one backwards. */
const candidates = (ids: number[]) =>
  ids.map((id) => ({
    tmdbId: id,
    title: `Wikipedia ${id}`,
    year: 1990,
    plot: `Plot ${id}`,
    passage: `Passage ${id}`,
    articleUrl: `https://en.wikipedia.org/wiki/${id}`,
  }));
async function* backwards(_: string, films: unknown[], count: number) {
  for (const i of range(0, count)) yield { index: films.length - 1 - i, reason: `Reason ${i}` };
}

const findFilm = vi.fn();
const prepare = () => prepareExamples(db, OWNER, findFilm);
const searches = async () =>
  (await pg.query<{ v: number; o: number }>("select visitor_searches v, owner_searches o from plot_search_usage")).rows[0];

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec("delete from plot_examples; delete from plot_search_usage; delete from user_films; delete from films");
  fetchPlotIndexVersion.mockReset().mockResolvedValue("v1");
  requestCandidates.mockReset().mockResolvedValue(candidates(range(100, 30)));
  pickFilms.mockReset().mockImplementation(backwards);
  findFilm.mockReset().mockImplementation(async (id: number) =>
    filmRow({ id, title: `Film ${id}`, release_date: "1999-01-01", poster_path: `/${id}.jpg` }, new Date()),
  );
});

describe("PLOT_EXAMPLES", () => {
  it("holds four to six different searches that people could type", () => {
    expect(PLOT_EXAMPLES.length).toBeGreaterThanOrEqual(4);
    expect(new Set(PLOT_EXAMPLES).size).toBe(PLOT_EXAMPLES.length);
    expect(PLOT_EXAMPLES.length).toBeLessThanOrEqual(6);
    for (const text of PLOT_EXAMPLES) expect(descriptionLength(text)).toBeLessThanOrEqual(DESCRIPTION_MAX);
  });
});

describe("prepareExamples", () => {
  it("prepares every example with one Gemini call each, counted as the Owner's searches", async () => {
    expect(await fetchReadyExamples(db)).toEqual([]);
    const report = await prepare();
    expect(report).toEqual({ plotIndexVersion: "v1", prepared: PLOT_EXAMPLES, failed: [], fetched: range(100, 30) });
    expect(pickFilms).toHaveBeenCalledTimes(PLOT_EXAMPLES.length);
    expect(await searches()).toEqual({ v: 0, o: PLOT_EXAMPLES.length });
    expect(await fetchReadyExamples(db)).toEqual(PLOT_EXAMPLES);
  });

  it("does nothing while the index stays the same, and starts again when it changes", async () => {
    await prepare();
    requestCandidates.mockClear();
    expect(await prepare()).toMatchObject({ prepared: [], failed: [] });
    expect(requestCandidates).not.toHaveBeenCalled();

    fetchPlotIndexVersion.mockResolvedValue("v2");
    requestCandidates.mockResolvedValue(candidates(range(200, 30)));
    expect((await prepare()).prepared).toEqual(PLOT_EXAMPLES);
    expect((await fetchExample(db, OWNER, FIRST, false))![0].tmdbId).toBe(200);
  });

  it.each([
    ["Gemini stops early", () => pickFilms.mockImplementation(async function* () { yield { index: 0, reason: "Only one" }; })],
    ["the API fails", () => requestCandidates.mockRejectedValue(new Error("down"))],
    ["the API finds nothing", () => requestCandidates.mockResolvedValue([])],
    ["TMDB doesn't answer", () => findFilm.mockRejectedValue(new Error("down"))],
  ])("keeps the old results when %s, and tries again on the next run", async (_, breakIt) => {
    await prepare();
    const before = await fetchExample(db, OWNER, FIRST, true);
    fetchPlotIndexVersion.mockResolvedValue("v2");
    requestCandidates.mockResolvedValue(candidates(range(200, 30)));
    breakIt();
    expect(await prepare()).toMatchObject({ prepared: [], failed: PLOT_EXAMPLES });
    expect(await fetchExample(db, OWNER, FIRST, true)).toEqual(before);

    requestCandidates.mockResolvedValue(candidates(range(100, 30)));
    pickFilms.mockImplementation(backwards);
    expect((await prepare()).prepared).toEqual(PLOT_EXAMPLES);
  });

  it("keeps the examples that worked when a later one fails", async () => {
    pickFilms.mockImplementation((text: string, films: unknown[], n: number) => backwards(text, films, text === SECOND ? 3 : n));
    expect((await prepare()).failed).toEqual([SECOND]);
    expect(await fetchReadyExamples(db)).toEqual(PLOT_EXAMPLES.filter((text) => text !== SECOND));
    pickFilms.mockClear().mockImplementation(backwards);
    expect((await prepare()).prepared).toEqual([SECOND]);
    expect(pickFilms).toHaveBeenCalledOnce();
  });

  it("never goes over the day's limit", async () => {
    await pg.query(
      `insert into plot_search_usage (day, visitor_searches, owner_searches)
       values ((now() at time zone 'America/Los_Angeles')::date, 350, 48)`,
    );
    const report = await prepare();
    expect(report.prepared).toEqual([FIRST, SECOND]);
    expect(report.failed).toEqual(PLOT_EXAMPLES.slice(2));
    expect(pickFilms).toHaveBeenCalledTimes(2);
    expect(await searches()).toEqual({ v: 350, o: 50 });
  });

  it("stops when the API can't say which index it has", async () => {
    fetchPlotIndexVersion.mockRejectedValue(new Error("no index"));
    await expect(prepare()).rejects.toThrow("no index");
    expect(requestCandidates).not.toHaveBeenCalled();
  });
});

describe("fetchExample", () => {
  it("gives Gemini's picks with reasons, or the API's first 15 with passages", async () => {
    await prepare();
    const explained = (await fetchExample(db, OWNER, FIRST, true))!;
    expect(explained.map((film) => film.tmdbId)).toEqual(range(115, 15).reverse());
    expect(explained[0]).toEqual({
      tmdbId: 129,
      title: "Film 129",
      year: 1999,
      posterPath: "/129.jpg",
      watched: false,
      reason: "Reason 0",
      passage: "Passage 129",
      articleUrl: "https://en.wikipedia.org/wiki/129",
    });
    const plain = (await fetchExample(db, OWNER, FIRST, false))!;
    expect(plain.map((film) => film.tmdbId)).toEqual(range(100, 15));
    expect(plain.map((film) => film.reason)).toEqual(Array(15).fill(null));
  });

  it("knows what is watched now, and says nothing about the Watchlist", async () => {
    await prepare();
    await pg.query("insert into user_films (user_id, tmdb_id, status) values ($1, 100, 'watched'), ($1, 101, 'watchlist')", [OWNER]);
    const films = (await fetchExample(db, OWNER, FIRST, false))!;
    expect(films.slice(0, 2).map((film) => film.watched)).toEqual([true, false]);
    expect(Object.keys(films[1]).sort()).toEqual(Object.keys(films[2]).sort());
  });

  it("has nothing for an example that isn't ready or isn't one of ours", async () => {
    expect(await fetchExample(db, OWNER, FIRST, true)).toBeNull();
    await prepare();
    await pg.query("update plot_examples set description = 'an old example' where description = $1", [FIRST]);
    expect(await fetchExample(db, OWNER, "an old example", true)).toBeNull();
    expect(await fetchReadyExamples(db)).toEqual(PLOT_EXAMPLES.slice(1));
  });
});
