// The end-to-end smoke test (ticket 17). Run it with `pnpm e2e`, which prepares the database and
// the environment first.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  // No retries: the test changes the database, so a second try would start from another state.
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    actionTimeout: 15_000,
    baseURL: "http://localhost:3100",
    channel: "chrome", // the installed Chrome; GitHub's Ubuntu image has it
    viewport: { width: 1280, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: [
    { command: "node e2e/fake-rec-api.mjs", url: "http://localhost:3101/health" },
    { command: "next start --port 3100", url: "http://localhost:3100", stdout: "pipe" },
  ],
});
