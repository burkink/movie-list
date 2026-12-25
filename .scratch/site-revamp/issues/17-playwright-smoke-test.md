# 17: Playwright smoke test in CI

**What to build:** Every PR runs one end-to-end test against a production build of the web app with a throwaway Neon branch: log in as the Owner, search for a Film, add it as Watched, see it at the top of 02 Watched, press Refresh, and see the New-releases row update (spec §12).

**Blocked by:** 08: ⌘K search and add / edit / remove a Watched film; 11: New-releases row and Refresh

**Status:** resolved

- [x] Login uses a test-only credentials method that exists only when `E2E_AUTH=1`. That variable is never set on Vercel, and a test asserts the method is unavailable without it.
- [x] The CI job creates a Neon branch, runs the migrations, seeds a few Watched films, runs the test, and deletes the branch even when the test fails.
- [x] TMDB is called for real with a CI secret. The test picks a stable, well-known Film.
- [x] The test runs in a few minutes, and a failure uploads the Playwright trace.

## Comments

**Built (2026-12-24).**

- **A separate Neon project.** The key sits in a public repo's secrets, so it is a project-scoped key for an empty project made only for this test. It can't reach the dev or production data.
- **No Neon GitHub actions.** `create-branch-action` doesn't mask the database password in the public logs, and `delete-branch-action` installs an unpinned CLI that would hold the key. `web/e2e/neon-branch.mjs` makes the same API calls. Branches also expire after an hour, in case the delete step never runs.
- **For you** is tested too (spec §12), against a stand-in for the Cloud Run API, so CI never calls the live service.
- **The password login** is off unless `E2E_AUTH=1`, and always off when `VERCEL` is set. `auth.test.ts` checks this against the real Better Auth handler, and that nobody can sign up.
- Uses the Chrome already on GitHub's Ubuntu image, so there is no browser to download.
- Run locally against a stand-in for Neon's HTTP API (not in the repo): passes in about 25 s, and fails as it should with the login off or a wrong TMDB key.

**Resolved (2026-12-25).** Merged in PR #95. The CI job passed against real Neon in 46 s: branch created, migrated, seeded, tested and deleted, with no database address or Neon key in the log. The trace upload and the cleanup after a *failed* browser test are set up (`if: failure()` / `if: always()`) but have not happened in CI yet.
