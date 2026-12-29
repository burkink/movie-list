import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";

import { countSearch, PLOT_LIMITS } from "./plot-limits";

const pg = new PGlite();
const db = drizzle(pg, { schema });
const PACIFIC_TODAY = "(now() at time zone 'America/Los_Angeles')::date";

/** Put the counters in a state, with the last Visitor search `ago` seconds back. */
async function usage({ visitors = 0, owner = 0, ago = 3600, daysBack = 0 }) {
  await pg.query("delete from plot_search_usage");
  await pg.query(
    `insert into plot_search_usage (day, visitor_searches, owner_searches, last_visitor_search_at)
     values (${PACIFIC_TODAY} - $3::int, $1, $2, now() - make_interval(secs => $4))`,
    [visitors, owner, daysBack, ago],
  );
}

async function counts() {
  const { rows } = await pg.query<{ visitors: number; owner: number; today: boolean }>(
    `select visitor_searches visitors, owner_searches owner, day = ${PACIFIC_TODAY} today from plot_search_usage`,
  );
  return rows;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
});

beforeEach(async () => {
  await pg.query("delete from plot_search_usage");
});

afterAll(async () => {
  await pg.close();
});

describe("countSearch", () => {
  it("counts the first search ever", async () => {
    expect(await countSearch(db, false)).toBeNull();
    expect(await counts()).toEqual([{ visitors: 1, owner: 0, today: true }]);
  });

  it("lets one of two Visitor searches at once through", async () => {
    const results = await Promise.all([countSearch(db, false), countSearch(db, false)]);
    expect(results.filter((r) => r === null)).toHaveLength(1);
    expect(results.find((r) => r !== null)).toEqual({ reason: "too-soon", waitSeconds: 60 });
    expect(await counts()).toEqual([{ visitors: 1, owner: 0, today: true }]);
  });

  it("says how long a Visitor has to wait, and lets them through after a minute", async () => {
    await usage({ visitors: 5, ago: 45 });
    expect(await countSearch(db, false)).toEqual({ reason: "too-soon", waitSeconds: 15 });
    await usage({ visitors: 5, ago: 60 });
    expect(await countSearch(db, false)).toBeNull();
    expect(await counts()).toEqual([{ visitors: 6, owner: 0, today: true }]);
  });

  it("has no minute limit for the Owner, whose searches don't make Visitors wait", async () => {
    await usage({ visitors: 5, ago: 1 });
    expect(await countSearch(db, true)).toBeNull();
    await usage({ visitors: 5, ago: 61 });
    expect(await countSearch(db, true)).toBeNull();
    expect(await countSearch(db, false)).toBeNull();
    expect(await counts()).toEqual([{ visitors: 6, owner: 1, today: true }]);
  });

  it("keeps the last 50 for the Owner", async () => {
    await usage({ visitors: PLOT_LIMITS.perDay - PLOT_LIMITS.reservedForOwner });
    const refusal = await countSearch(db, false);
    expect(refusal).toMatchObject({ reason: "day-used-up" });
    for (let i = 0; i < PLOT_LIMITS.reservedForOwner; i++) expect(await countSearch(db, true)).toBeNull();
    expect(await countSearch(db, true)).toMatchObject({ reason: "day-used-up" });
    expect(await counts()).toEqual([{ visitors: 350, owner: 50, today: true }]);
  });

  it("stops everyone at 400, also when the Owner used more than 50", async () => {
    await usage({ visitors: 200, owner: 199 });
    expect(await countSearch(db, false)).toBeNull();
    expect(await countSearch(db, true)).toMatchObject({ reason: "day-used-up" });
    expect(await countSearch(db, false)).toMatchObject({ reason: "day-used-up" }); // not "too soon"
  });

  it("reopens at the next midnight Pacific time", async () => {
    await usage({ visitors: 350 });
    const refusal = await countSearch(db, false);
    if (refusal?.reason !== "day-used-up") throw new Error("expected the day to be used up");
    const reopens = new Date(refusal.reopensAt);
    expect(reopens.toLocaleTimeString("en-GB", { timeZone: "America/Los_Angeles" })).toBe("00:00:00");
    const hours = (reopens.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(0);
    expect(hours).toBeLessThanOrEqual(25); // the day the clocks go back
  });

  it("starts from zero on a new day, but still keeps the minute", async () => {
    await usage({ visitors: 350, owner: 50, daysBack: 1 });
    expect(await countSearch(db, false)).toBeNull();
    expect(await counts()).toEqual([{ visitors: 1, owner: 0, today: true }]);
    await usage({ visitors: 350, owner: 50, daysBack: 1, ago: 20 });
    expect(await countSearch(db, false)).toEqual({ reason: "too-soon", waitSeconds: 40 });
    expect(await countSearch(db, true)).toBeNull();
    expect(await counts()).toEqual([{ visitors: 0, owner: 1, today: true }]);
  });

  it("doesn't go back a day for a search that began before midnight", async () => {
    await usage({ visitors: 3, daysBack: -1 }); // the row is already on tomorrow
    expect(await countSearch(db, false)).toBeNull();
    const { rows } = await pg.query(`select visitor_searches v, day = ${PACIFIC_TODAY} + 1 tomorrow from plot_search_usage`);
    expect(rows).toEqual([{ v: 4, tomorrow: true }]);
  });

  it("can't hold a second row", async () => {
    await expect(
      pg.query("insert into plot_search_usage (id, day, visitor_searches, owner_searches) values (2, now(), 0, 0)"),
    ).rejects.toThrow(/plot_search_usage_one_row/);
  });
});
