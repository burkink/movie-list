import { sql } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";

import { db } from "@/db";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps SQL responses out of Next's fetch cache, which outlives a build", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ fields: [], rows: [], rowCount: 0 }));
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("DATABASE_URL", "postgresql://user:not-a-password@db.example.test/films");

  await db().execute(sql`select 1`);

  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][1]?.cache).toBe("no-store");
});
