import { PGlite } from "@electric-sql/pglite";
import { hashPassword } from "better-auth/crypto";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/db/schema";

const pg = new PGlite();
const testDb = drizzle(pg, { schema });
vi.mock("@/db", () => ({ db: () => testDb }));

const EMAIL = "owner@e2e.test";
const PASSWORD = "a-password-only-this-test-knows";

/** POST to the real Better Auth handler, configured from the current environment. */
async function post(path: string, body: object) {
  vi.resetModules();
  const { auth } = await import("./auth");
  return auth.handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000", host: "localhost:3000" },
      body: JSON.stringify(body),
    }),
  );
}
const signIn = (password = PASSWORD) => post("/sign-in/email", { email: EMAIL, password });
const sessions = async () => (await pg.query<{ n: number }>("select count(*)::int n from session")).rows[0].n;

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "./drizzle" });
  await testDb.insert(schema.user).values({ id: "u1", name: "Owner", email: EMAIL, githubId: "1" });
  await testDb
    .insert(schema.account)
    .values({ id: "a1", accountId: "u1", providerId: "credential", userId: "u1", password: await hashPassword(PASSWORD) });
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.query("delete from session");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-test-secret-test-secret");
  vi.stubEnv("OWNER_GITHUB_ID", "1");
  vi.stubEnv("E2E_AUTH", undefined);
  vi.stubEnv("VERCEL", undefined);
});

describe("the test-only password login", () => {
  it("works with E2E_AUTH=1, so the refusals below mean something", async () => {
    vi.stubEnv("E2E_AUTH", "1");
    expect((await signIn()).status).toBe(200);
    expect(await sessions()).toBe(1);
    expect((await signIn("wrong-password")).status).toBe(401);
  });

  it.each([
    ["E2E_AUTH isn't set", {}],
    ["E2E_AUTH is anything but 1", { E2E_AUTH: "true" }],
    ["the site runs on Vercel, even with E2E_AUTH=1", { E2E_AUTH: "1", VERCEL: "1" }],
  ])("doesn't exist when %s", async (_, env) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    const res = await signIn();
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "EMAIL_PASSWORD_DISABLED" });
    expect(await sessions()).toBe(0);
  });

  it("never lets anyone create an account", async () => {
    vi.stubEnv("E2E_AUTH", "1");
    const res = await post("/sign-up/email", { email: "someone@e2e.test", password: PASSWORD, name: "Someone" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await pg.query<{ n: number }>('select count(*)::int n from "user"')).rows[0].n).toBe(1);
  });
});
