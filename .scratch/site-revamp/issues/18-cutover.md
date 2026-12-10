# 18: Cutover

**What to build:** The new site is the only one. Final data is loaded, the legacy app and its plumbing are gone, the old secrets are revoked, and the repo has no dead code (spec §13, §14 P5, ADR 0001).

**Blocked by:** 05: Sort and filter the Watched list; 06: Film page and modal; 07: 03 Stats; 12: Save / Not now / Not interested on recommendations; 15: For-you row; 16: Keep TMDB data under 6 months old; 17: Playwright smoke test in CI

**Status:** ready-for-human

**Owner steps (manual):** stop adding Films in Streamlit, shut down the Streamlit Cloud app, revoke the old GitHub token and OMDB key, resolve the manual-fix list, and write the Hero and About copy.

- [ ] The migration script runs one last time against production Neon after the last Streamlit change, and the counts match.
- [ ] A `legacy/` git tag points at the last commit containing the parquet data, recommendation JSON and Streamlit app.
- [ ] Removed from `main`: the Streamlit app and its config, the GitHub-sync "Add movie" PR flow, the OMDB code, the poetry leftovers, the broken scheduled retrain script, the legacy data files and the old recommendation scripts superseded by the `ml` package.
- [ ] The README describes the new site, how to run each part locally, the workflows and the free-tier setup.
- [ ] An accessibility pass is done: keyboard navigation, focus states, contrast in both themes, alt text and placeholder cards.
- [ ] The production site works end to end for a Visitor and for the Owner.
