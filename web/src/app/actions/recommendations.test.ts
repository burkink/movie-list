import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";

const OWNER = "74071301";
const pg = new PGlite();
const testDb = drizzle(pg, { schema });

const requireOwner = vi.fn();
const updateTag = vi.fn();

class NotOwnerError extends Error {
  constructor() {
    super("Only the Owner can do this.");
  }
}
class TmdbError extends Error {}

vi.mock("next/cache", () => ({ updateTag }));
vi.mock("@/db", () => ({ db: () => testDb }));
vi.mock("@/lib/require-owner", () => ({ requireOwner, NotOwnerError }));
vi.mock("@/lib/tmdb", () => ({ TmdbError }));

const { actOnRecommendation, undoRecommendationAction, getActedOn, getOwnerStates, getDismissed, endDismissal } =
  await import("./recommendations");

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "./drizzle" });
  await pg.query("insert into films (tmdb_id, title) values (1, 'Seed')");
  await pg.query("insert into user_films (user_id, tmdb_id, status, liked) values ($1, 1, 'watched', true)", [OWNER]);
});

afterAll(async () => {
  await pg.close();
});

beforeEach(() => {
  vi.stubEnv("OWNER_GITHUB_ID", OWNER);
  requireOwner.mockReset().mockResolvedValue({ user: { githubId: OWNER } });
  updateTag.mockReset();
});

describe("card actions", () => {
  const film = 700;
  async function rows(table: string) {
    const { rows } = await pg.query(`select * from ${table} where tmdb_id = $1`, [film]);
    return rows.length;
  }

  beforeAll(async () => {
    await pg.query("insert into films (tmdb_id, title, year) values ($1, 'Card film', 2025)", [film]);
  });

  it("refuses a Visitor for every card action", async () => {
    requireOwner.mockRejectedValue(new NotOwnerError());
    const refused = { ok: false, error: "Only the Owner can do this." };
    expect(await actOnRecommendation(film, "save")).toEqual(refused);
    expect(await undoRecommendationAction(film, { watchlistSince: null, dismissal: null })).toEqual(refused);
    expect(await getActedOn([film])).toEqual(refused);
    expect(await getOwnerStates([film])).toEqual(refused);
    expect(await getDismissed()).toEqual(refused);
    expect(await endDismissal(film)).toEqual(refused);
    expect((await rows("user_films")) + (await rows("dismissals"))).toBe(0);
  });

  it("saves, then Undo removes it again, with no cache changes", async () => {
    const res = await actOnRecommendation(film, "save");
    expect(res).toEqual({ ok: true, value: { watchlistSince: null, dismissal: null } });
    expect(await getActedOn([film, 1])).toEqual({ ok: true, value: [film, 1] });
    expect(await undoRecommendationAction(film, res.ok && res.value)).toEqual({ ok: true, value: null });
    expect(await rows("user_films")).toBe(0);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("snoozes, then switching to Not interested returns the Snooze for Undo", async () => {
    await actOnRecommendation(film, "snooze");
    const res = await actOnRecommendation(film, "never");
    expect(res).toMatchObject({ ok: true, value: { watchlistSince: null, dismissal: { kind: "snooze" } } });
    expect(await getDismissed()).toMatchObject({ ok: true, value: [{ tmdbId: film, kind: "never", until: null }] });
    await undoRecommendationAction(film, res.ok && res.value);
    expect(await getDismissed()).toMatchObject({ ok: true, value: [{ tmdbId: film, kind: "snooze" }] });
    expect(await endDismissal(film)).toEqual({ ok: true, value: null });
    expect(await endDismissal(film)).toMatchObject({ ok: false });
    expect(await getActedOn([film])).toEqual({ ok: true, value: [] });
  });

  it("says what the Owner has done with each film", async () => {
    const states = async () => {
      const res = await getOwnerStates([film, 1, 999]);
      return res.ok && res.value;
    };
    expect(await states()).toEqual({ 1: "watched" });
    await actOnRecommendation(film, "save");
    expect(await states()).toEqual({ 1: "watched", [film]: "saved" });
    await actOnRecommendation(film, "snooze");
    expect(await states()).toEqual({ 1: "watched", [film]: "dismissed" });
    await pg.query("update dismissals set until = now() - interval '1 minute'");
    expect(await states()).toEqual({ 1: "watched" });
    await endDismissal(film);
    expect(await getOwnerStates("700")).toMatchObject({ ok: false });
  });

  it("refuses a Watched film and bad input", async () => {
    expect(await actOnRecommendation(1, "never")).toEqual({ ok: false, error: "You've already watched this film." });
    expect(await actOnRecommendation(1, "save")).toEqual({ ok: false, error: "You've already watched this film." });
    expect(await actOnRecommendation(film, "delete")).toEqual({ ok: false, error: "Unknown action." });
    expect(await actOnRecommendation("700", "save")).toMatchObject({ ok: false });
    expect(await undoRecommendationAction(film, { watchlistSince: "yesterday", dismissal: null })).toEqual({
      ok: false,
      error: "Can't undo that.",
    });
    expect(await getActedOn("700")).toMatchObject({ ok: false });
  });
});
