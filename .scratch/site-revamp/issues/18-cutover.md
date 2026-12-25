# 18: Cutover

**What to build:** The new site is the only one. Final data is loaded, the legacy app and its plumbing are gone, the old secrets are revoked, and the repo has no dead code (spec §13, §14 P5, ADR 0001).

**Blocked by:** 05: Sort and filter the Watched list; 06: Film page and modal; 07: 03 Stats; 12: Save / Not now / Not interested on recommendations; 15: For-you row; 16: Keep TMDB data under 6 months old; 17: Playwright smoke test in CI

**Status:** resolved

**Owner steps (manual):** stop adding Films in Streamlit, shut down the Streamlit Cloud app, revoke the old GitHub token and OMDB key, resolve the manual-fix list, and write the Hero and About copy.

- [x] The migration script runs one last time against production Neon after the last Streamlit change, and the counts match.
- [x] A `legacy/` git tag points at the last commit containing the parquet data, recommendation JSON and Streamlit app.
- [x] Removed from `main`: the Streamlit app and its config, the GitHub-sync "Add movie" PR flow, the OMDB code, the poetry leftovers, the broken scheduled retrain script, the legacy data files and the old recommendation scripts superseded by the `ml` package.
- [x] The README describes the new site, how to run each part locally, the workflows and the free-tier setup.
- [x] An accessibility pass is done: keyboard navigation, focus states, contrast in both themes, alt text and placeholder cards.
- [x] The production site works end to end for a Visitor and for the Owner.

## Comments

**2026-12-25.**

- **Final load: nothing to load.** The parquet file has not changed since the import on 2026-12-17. A read-only comparison with production found all 695 imported films there and 0 differences, so the script was not run again. 9 more films were added on the site (704 in all).
- **Manual-fix list: closed.** An older copy of the list names the 4 rows without an IMDb ID. None is a single film: *True Detective* (199) and *Misfits* (455) are series, 361 is a heading ("Frank Ocean's 100 favourite films"), and 497 is the Manhattan Short festival.
- **Accessibility.** axe (WCAG 2.2 A/AA and best practice) finds nothing on every page and dialog, in both themes, at 1280 and 375 px. Fixed: low contrast of small text in the light theme, card buttons under 24 px on phones, buttons nested inside search options, and keyboard focus lost after closing a dialog (now also in the browser test). One focus ring everywhere. All images have alt text; placeholder cards were checked.
- **Visitors** can already use the site without a Vercel login at movie-list-tawny-alpha.vercel.app. Only the team address (`movie-list-movie-list1.vercel.app`) is protected. GitHub login now returns to the public address.
- **Tag.** `legacy/streamlit` points at bec9f37, the last commit on `main` with the old app and its data.
- **Bug found on the way.** Opening a film while logged in logged a database error containing the session token, because Next.js cut off a query it had started ahead of time. `getCommentForOwner` now waits for a real request.
- **Merged** as PR #96 (3346783) after the Streamlit Cloud app was deleted (404). Production checked as a Visitor: main page, Watched, Stats and a film page load. The API was redeployed and its smoke check passed.
- **Login** on the public address works (confirmed by the Owner). The `OMDB_API_KEY` secret is deleted from GitHub.
- **Resolved (2026-12-25).** The Hero and About texts are live (PR #97). On the public address the Owner logged in and refreshed both rows (12 films each), and confirmed that the old GitHub token is revoked.
