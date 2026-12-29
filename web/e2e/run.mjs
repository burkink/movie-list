// Runs the Playwright smoke test against a throwaway database (ticket 17): migrate, seed, build,
// test. Everything the site needs is set here, so nothing is taken from .env.local but the TMDB key.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const url = process.env.E2E_DATABASE_URL;
if (!url) {
  console.error("Set E2E_DATABASE_URL to an empty Neon branch made for this run. See web/README.md.");
  process.exit(1);
}

const random = () => randomBytes(24).toString("hex");
const env = {
  ...process.env,
  DATABASE_URL: url,
  E2E_AUTH: "1",
  E2E_PASSWORD: random(),
  OWNER_GITHUB_ID: "1",
  BETTER_AUTH_URL: "http://localhost:3100",
  BETTER_AUTH_SECRET: random(),
  GITHUB_CLIENT_ID: "not-used",
  GITHUB_CLIENT_SECRET: "not-used",
  REC_API_URL: "http://localhost:3101",
  REC_API_SECRET: random(),
  CRON_SECRET: random(),
  GEMINI_API_URL: "http://localhost:3101/gemini",
  GEMINI_API_KEY: random(),
};

for (const step of ["drizzle-kit migrate", "node e2e/seed.mjs", "next build", "playwright test"]) {
  console.log(`\n> ${step}`);
  const { status } = spawnSync(step, { env, shell: true, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}
