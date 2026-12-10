# 17: Playwright smoke test in CI

**What to build:** Every PR runs one end-to-end test against a production build of the web app with a throwaway Neon branch: log in as the Owner, search for a Film, add it as Watched, see it at the top of 02 Watched, press Refresh, and see the New-releases row update (spec §12).

**Blocked by:** 08: ⌘K search and add / edit / remove a Watched film; 11: New-releases row and Refresh

**Status:** ready-for-agent

- [ ] Login uses a test-only credentials method that exists only when `E2E_AUTH=1`. That variable is never set on Vercel, and a test asserts the method is unavailable without it.
- [ ] The CI job creates a Neon branch, runs the migrations, seeds a few Watched films, runs the test, and deletes the branch even when the test fails.
- [ ] TMDB is called for real with a CI secret. The test picks a stable, well-known Film.
- [ ] The test runs in a few minutes, and a failure uploads the Playwright trace.
