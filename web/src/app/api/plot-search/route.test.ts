import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";
import type { PlotSearchOutcome } from "@/lib/plot-search";
import { filmRow } from "@/lib/tmdb-map";

const OWNER = "74071301";
const DESCRIPTION = "my very private wish";
const pg = new PGlite();
const testDb = drizzle(pg, { schema });

const getSession = vi.fn();
const revalidateTag = vi.fn();
const findFilmRow = vi.fn();
const fetchMock = vi.fn();
let log = vi.spyOn(console, "error");

vi.mock("next/cache", () => ({ revalidateTag }));
vi.mock("@/db", () => ({ db: () => testDb }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("@/lib/tmdb", () => ({ findFilmRow }));

const { POST } = await import("./route");

const search = { description: DESCRIPTION, decade: null, genre: null, language: null, hiddenGems: false };
const COOKIE = { cookie: "better-auth.session_token=abc" };

function post(body: unknown = search, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/plot-search", {
      method: "POST",
      headers: { "sec-fetch-site": "same-origin", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

async function matchesOf(res: Response) {
  const outcome = (await res.json()) as PlotSearchOutcome;
  if (!outcome.ok) throw new Error(`not ok: ${JSON.stringify(outcome)}`);
  return outcome;
}

/** The API finds films 100, 101, … in this order. */
function candidates(n = 30) {
  fetchMock.mockImplementation(async () =>
    Response.json({
      candidates: Array.from({ length: n }, (_, i) => ({
        tmdb_id: 100 + i,
        passage: `Passage ${100 + i}`,
        article_url: `https://en.wikipedia.org/wiki/${100 + i}`,
      })),
    }),
  );
}

const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
const usage = async () =>
  (await pg.query<{ v: number; o: number }>("select visitor_searches v, owner_searches o from plot_search_usage")).rows[0];

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "./drizzle" });
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec("delete from plot_search_usage; delete from user_films; delete from dismissals; delete from films");
  vi.stubEnv("OWNER_GITHUB_ID", OWNER);
  vi.stubEnv("REC_API_URL", "https://api.example.test/");
  vi.stubEnv("REC_API_SECRET", "s3cret-value");
  vi.stubGlobal("fetch", fetchMock);
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  getSession.mockReset().mockResolvedValue({ user: { githubId: OWNER } });
  revalidateTag.mockReset();
  fetchMock.mockReset();
  candidates();
  findFilmRow
    .mockReset()
    .mockImplementation(async (id: number) =>
      filmRow({ id, title: `Film ${id}`, release_date: "1999-01-01", poster_path: `/${id}.jpg` }, new Date()),
    );
});

afterEach(() => {
  const logged = JSON.stringify(log.mock.calls.flat().map(String));
  for (const secret of [DESCRIPTION, "Passage", "Film 1", "s3cret-value"]) expect(logged).not.toContain(secret);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/plot-search", () => {
  it("refuses another site and a bad search before counting anything", async () => {
    expect((await post(search, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    for (const body of ["not json", {}, { ...search, description: "ab" }, { ...search, genre: "Romcom" }]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ ok: false, reason: "invalid" });
    }
    expect(await usage()).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives a Visitor 15 films in the API's order, stored and with their passages", async () => {
    const res = await post();
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { matches, incomplete, waitSeconds } = await matchesOf(res);
    expect(matches.map((m) => m.tmdbId)).toEqual(range(100, 15));
    expect(matches[0]).toEqual({
      tmdbId: 100,
      title: "Film 100",
      year: 1999,
      posterPath: "/100.jpg",
      watched: false,
      passage: "Passage 100",
      articleUrl: "https://en.wikipedia.org/wiki/100",
    });
    expect({ incomplete, waitSeconds }).toEqual({ incomplete: false, waitSeconds: 60 });
    const { rows } = await pg.query("select tmdb_id from films");
    expect(rows).toHaveLength(15); // the other 15 candidates are never fetched
    expect(revalidateTag).toHaveBeenCalledWith("film-100", { expire: 0 });
    expect(getSession).not.toHaveBeenCalled();
  });

  it("asks TMDB only for films the site doesn't have", async () => {
    await pg.query("insert into films (tmdb_id, title) values (100, 'Stored')");
    expect((await matchesOf(await post())).matches[0].title).toBe("Stored");
    expect(findFilmRow.mock.calls.map(([id]) => id)).toEqual(range(101, 14));
  });

  it("replaces films TMDB no longer has with the next candidates", async () => {
    const found = findFilmRow.getMockImplementation()!;
    findFilmRow.mockImplementation(async (id: number) => ([100, 107, 115].includes(id) ? null : found(id)));
    const { matches, incomplete } = await matchesOf(await post());
    expect(matches.map((m) => m.tmdbId)).toEqual([...range(101, 6), ...range(108, 7), 116, 117]);
    expect(incomplete).toBe(false);
  });

  it("shows what it can when TMDB fails, and says so", async () => {
    await pg.query("insert into films (tmdb_id, title) values (103, 'Stored')");
    await pg.query("insert into films (tmdb_id, title, fetched_at) values (104, 'Old', now() - interval '1 year')");
    findFilmRow.mockRejectedValue(new Error("TMDB /movie/100 answered 500: Film 100"));
    const { matches, incomplete } = await matchesOf(await post());
    expect(matches.map((m) => m.title)).toEqual(["Stored", "Old"]);
    expect(incomplete).toBe(true);
  });

  it("fails, but still counts, when TMDB has nothing to show", async () => {
    findFilmRow.mockRejectedValue(new Error("down"));
    const res = await post();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, reason: "failed", message: "TMDB didn't answer", waitSeconds: 60 });
    expect(await usage()).toEqual({ v: 1, o: 0 });
  });

  it("can find nothing", async () => {
    candidates(0);
    expect((await matchesOf(await post())).matches).toEqual([]);
  });

  it("tells a Visitor what is watched, and nothing about the Watchlist or Dismissals", async () => {
    for (const id of [100, 101, 102, 103]) await pg.query("insert into films (tmdb_id, title) values ($1, 'x')", [id]);
    await pg.query(
      "insert into user_films (user_id, tmdb_id, status, liked) values ($1, 100, 'watched', true), ('other', 103, 'watched', true)",
      [OWNER],
    );
    await pg.query("insert into user_films (user_id, tmdb_id, status) values ($1, 101, 'watchlist')", [OWNER]);
    await pg.query("insert into dismissals (user_id, tmdb_id, kind) values ($1, 102, 'never')", [OWNER]);
    const { matches } = await matchesOf(await post());
    expect(matches.filter((m) => m.watched).map((m) => m.tmdbId)).toEqual([100]);
    const [, saved, dismissed, plain] = matches;
    for (const film of [saved, dismissed]) {
      expect(film).toEqual({ ...plain, tmdbId: film.tmdbId, passage: film.passage, articleUrl: film.articleUrl });
    }
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).exclude_tmdb_ids).toEqual([]);
  });

  it("leaves out what the Owner dismissed, for the Owner only", async () => {
    for (const id of [100, 101, 102, 103]) await pg.query("insert into films (tmdb_id, title) values ($1, 'x')", [id]);
    await pg.query(
      `insert into dismissals (user_id, tmdb_id, kind, until) values
        ($1, 100, 'never', null), ($1, 101, 'snooze', now() + interval '1 day'),
        ($1, 102, 'snooze', now() - interval '1 day'), ('other', 103, 'never', null)`,
      [OWNER],
    );
    const excluded = () => JSON.parse(fetchMock.mock.lastCall![1].body).exclude_tmdb_ids.sort();

    await post(search, COOKIE);
    expect(excluded()).toEqual([100, 101]); // the ended Snooze lets its film back in
    getSession.mockResolvedValue({ user: { githubId: "1" } });
    await matchesOf(await post(search, COOKIE));
    expect(excluded()).toEqual([]);
  });

  it("sends the Owner nothing private with the films either", async () => {
    await pg.query("insert into films (tmdb_id, title) values (100, 'x')");
    await pg.query("insert into user_films (user_id, tmdb_id, status) values ($1, 100, 'watchlist')", [OWNER]);
    const { matches } = await matchesOf(await post(search, COOKIE));
    expect(Object.keys(matches[0]).sort()).toEqual(
      ["articleUrl", "passage", "posterPath", "title", "tmdbId", "watched", "year"], // no "saved"
    );
  });

  it("makes the next Visitor wait, without calling the API", async () => {
    await post();
    fetchMock.mockClear();
    const res = await post();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, reason: "too-soon", waitSeconds: expect.any(Number) });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await usage()).toEqual({ v: 1, o: 0 });
  });

  it("doesn't make the Owner wait", async () => {
    await post();
    for (let i = 0; i < 2; i++) expect((await matchesOf(await post(search, COOKIE))).waitSeconds).toBeNull();
    expect(await usage()).toEqual({ v: 1, o: 2 });
  });

  it("treats any other session as a Visitor", async () => {
    getSession.mockResolvedValue({ user: { githubId: "1" } });
    expect((await matchesOf(await post(search, COOKIE))).waitSeconds).toBe(60);
    getSession.mockResolvedValue(null);
    expect((await post(search, COOKIE)).status).toBe(429);
  });

  it("explains an API failure, which counts", async () => {
    fetchMock.mockRejectedValue(new DOMException(DESCRIPTION, "TimeoutError"));
    const res = await post();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      ok: false,
      reason: "failed",
      message: "the search service took too long",
      waitSeconds: 60,
    });
    expect(await usage()).toEqual({ v: 1, o: 0 });
  });

  it("searches nothing when the limits can't be checked", async () => {
    await pg.exec("alter table plot_search_usage rename to gone");
    try {
      const res = await post();
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, reason: "failed", message: "something went wrong", waitSeconds: null });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      await pg.exec("alter table gone rename to plot_search_usage");
    }
  });
});
