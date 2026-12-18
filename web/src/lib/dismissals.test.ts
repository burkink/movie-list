import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";

import {
  dismiss,
  fetchActedOn,
  fetchDismissed,
  fetchPriorState,
  parsePriorState,
  type PriorState,
  removeDismissal,
  restorePriorState,
} from "./dismissals";
import { fetchExclusions } from "./recs-mutations";
import { addWatched, saveToWatchlist } from "./watched-mutations";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const OWNER = "74071301";
const NOTHING: PriorState = { watchlistSince: null, dismissal: null };

async function state(tmdbId: number, user = OWNER) {
  const [films, dismissed] = await Promise.all([
    pg.query<{ status: string }>("select status::text from user_films where user_id = $1 and tmdb_id = $2", [user, tmdbId]),
    pg.query<{ kind: string; days: number | null }>(
      "select kind::text, round(extract(epoch from until - now()) / 86400)::int days from dismissals where user_id = $1 and tmdb_id = $2",
      [user, tmdbId],
    ),
  ]);
  return { status: films.rows[0]?.status ?? null, dismissal: dismissed.rows[0] ?? null };
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  for (let id = 1; id <= 12; id++) {
    await pg.query("insert into films (tmdb_id, title, year) values ($1, $2, 2025)", [id, `Film ${id}`]);
  }
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.query("delete from dismissals");
  await pg.query("delete from user_films");
});

describe("dismiss", () => {
  it("snoozes a Film for 90 days, or marks it Not interested for good", async () => {
    expect(await dismiss(db, OWNER, 1, "snooze")).toBe(true);
    expect(await dismiss(db, OWNER, 2, "never")).toBe(true);
    expect(await state(1)).toEqual({ status: null, dismissal: { kind: "snooze", days: 90 } });
    expect(await state(2)).toEqual({ status: null, dismissal: { kind: "never", days: null } });
  });

  it("turns a Snooze into Not interested and back, keeping one row", async () => {
    await dismiss(db, OWNER, 1, "snooze");
    await dismiss(db, OWNER, 1, "never");
    expect(await state(1)).toEqual({ status: null, dismissal: { kind: "never", days: null } });
    await dismiss(db, OWNER, 1, "snooze");
    expect((await state(1)).dismissal).toEqual({ kind: "snooze", days: 90 });
  });

  it("takes a saved Film off the Watchlist: one state wins", async () => {
    await saveToWatchlist(db, OWNER, 3);
    expect(await dismiss(db, OWNER, 3, "never")).toBe(true);
    expect(await state(3)).toEqual({ status: null, dismissal: { kind: "never", days: null } });
  });

  it("refuses a Watched film and changes nothing", async () => {
    await addWatched(db, OWNER, 4, { liked: true, watchedOn: null, comment: null });
    expect(await dismiss(db, OWNER, 4, "snooze")).toBe(false);
    expect(await state(4)).toEqual({ status: "watched", dismissal: null });
  });
});

describe("saving or watching a dismissed Film", () => {
  it("saving ends the Dismissal, leaving only the Watchlist entry", async () => {
    await dismiss(db, OWNER, 5, "never");
    expect(await saveToWatchlist(db, OWNER, 5)).toBe("saved");
    expect(await state(5)).toEqual({ status: "watchlist", dismissal: null });
  });

  it("marking it watched ends the Dismissal too", async () => {
    await dismiss(db, OWNER, 6, "snooze");
    await addWatched(db, OWNER, 6, { liked: false, watchedOn: null, comment: null });
    expect(await state(6)).toEqual({ status: "watched", dismissal: null });
  });

  it("leaves another user's rows alone", async () => {
    await pg.query("insert into dismissals (user_id, tmdb_id, kind) values ('someone-else', 7, 'never')");
    await saveToWatchlist(db, OWNER, 7);
    expect(await state(7, "someone-else")).toEqual({ status: null, dismissal: { kind: "never", days: null } });
  });
});

describe("Undo", () => {
  it("restores 'nothing' after each action", async () => {
    for (const act of [() => saveToWatchlist(db, OWNER, 8), () => dismiss(db, OWNER, 8, "snooze"), () => dismiss(db, OWNER, 8, "never")]) {
      const prior = await fetchPriorState(db, OWNER, 8);
      expect(prior).toEqual(NOTHING);
      await act();
      await restorePriorState(db, OWNER, 8, prior);
      expect(await state(8)).toEqual({ status: null, dismissal: null });
    }
  });

  it("puts a Watchlist entry back exactly, with its original date", async () => {
    await pg.query(
      "insert into user_films (user_id, tmdb_id, status, created_at) values ($1, 9, 'watchlist', '2026-11-01T10:00:00Z')",
      [OWNER],
    );
    const prior = await fetchPriorState(db, OWNER, 9);
    expect(prior).toEqual({ watchlistSince: "2026-11-01T10:00:00.000Z", dismissal: null });
    await dismiss(db, OWNER, 9, "never");
    await restorePriorState(db, OWNER, 9, prior);
    expect(await state(9)).toEqual({ status: "watchlist", dismissal: null });
    expect(await fetchPriorState(db, OWNER, 9)).toEqual(prior);
  });

  it("puts a Snooze back exactly, with its original end date", async () => {
    await pg.query(
      "insert into dismissals (user_id, tmdb_id, kind, until, created_at) values ($1, 10, 'snooze', '2027-01-15T00:00:00Z', '2026-10-17T00:00:00Z')",
      [OWNER],
    );
    const prior = await fetchPriorState(db, OWNER, 10);
    await saveToWatchlist(db, OWNER, 10);
    expect(await state(10)).toEqual({ status: "watchlist", dismissal: null });
    await restorePriorState(db, OWNER, 10, prior);
    expect(await fetchPriorState(db, OWNER, 10)).toEqual({
      watchlistSince: null,
      dismissal: { kind: "snooze", until: "2027-01-15T00:00:00.000Z", since: "2026-10-17T00:00:00.000Z" },
    });
  });

  it("never touches a Film watched in the meantime", async () => {
    const prior = await fetchPriorState(db, OWNER, 11);
    await saveToWatchlist(db, OWNER, 11);
    await addWatched(db, OWNER, 11, { liked: true, watchedOn: null, comment: null });
    await restorePriorState(db, OWNER, 11, { ...prior, watchlistSince: "2026-11-01T00:00:00Z" });
    expect(await state(11)).toEqual({ status: "watched", dismissal: null });
  });
});

describe("the Dismissed drawer and the rows", () => {
  it("lists current Dismissals, newest first, and leaves out expired Snoozes", async () => {
    await dismiss(db, OWNER, 1, "never");
    await pg.query("update dismissals set created_at = now() - interval '1 day'");
    await dismiss(db, OWNER, 2, "snooze");
    await pg.query(
      "insert into dismissals (user_id, tmdb_id, kind, until) values ($1, 3, 'snooze', now() - interval '1 day')",
      [OWNER],
    );
    const list = await fetchDismissed(db, OWNER);
    expect(list.map((d) => [d.tmdbId, d.kind])).toEqual([
      [2, "snooze"],
      [1, "never"],
    ]);
    expect(list[1]).toMatchObject({ title: "Film 1", year: 2025, until: null });
    expect(Date.parse(list[0].until!)).toBeGreaterThan(Date.now() + 89 * 86_400_000);
  });

  it("removes a Dismissal, once", async () => {
    await dismiss(db, OWNER, 1, "never");
    expect(await removeDismissal(db, OWNER, 1)).toBe(true);
    expect(await removeDismissal(db, OWNER, 1)).toBe(false);
  });

  it("an expired Snooze no longer hides a Film or keeps it out of a Refresh", async () => {
    await dismiss(db, OWNER, 1, "snooze");
    await dismiss(db, OWNER, 2, "never");
    await saveToWatchlist(db, OWNER, 3);
    expect(await fetchActedOn(db, OWNER, [1, 2, 3, 4])).toEqual([1, 2, 3]);
    expect([...(await fetchExclusions(db, OWNER, "tmdb_new", 3)).excluded].sort()).toEqual([1, 2, 3]);

    await pg.query("update dismissals set until = now() - interval '1 minute' where tmdb_id = 1");
    expect(await fetchActedOn(db, OWNER, [1, 2, 3, 4])).toEqual([2, 3]);
    expect([...(await fetchExclusions(db, OWNER, "tmdb_new", 3)).excluded].sort()).toEqual([2, 3]);
    expect(await fetchActedOn(db, OWNER, [])).toEqual([]);
  });
});

describe("parsePriorState", () => {
  it("accepts the states Undo can restore", () => {
    const since = "2026-11-01T00:00:00.000Z";
    for (const ok of [
      NOTHING,
      { watchlistSince: since, dismissal: null },
      { watchlistSince: null, dismissal: { kind: "never", until: null, since } },
      { watchlistSince: null, dismissal: { kind: "snooze", until: "2027-02-01T00:00:00.000Z", since } },
    ]) {
      expect(parsePriorState(ok)).toEqual(ok);
    }
  });

  it("rejects anything else", () => {
    const since = "2026-11-01T00:00:00.000Z";
    for (const bad of [
      null,
      "nothing",
      {},
      { watchlistSince: "soon", dismissal: null },
      { watchlistSince: null, dismissal: { kind: "snooze", until: null, since } },
      { watchlistSince: null, dismissal: { kind: "never", until: since, since } },
      { watchlistSince: null, dismissal: { kind: "forever", until: null, since } },
      { watchlistSince: null, dismissal: { kind: "never", until: null } },
    ]) {
      expect(parsePriorState(bad)).toBeNull();
    }
  });
});
