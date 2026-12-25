# 03: Plot search endpoint (local)

**What to build:** `POST /v1/plot-search` in the existing API. Given a description, optional filters and TMDB IDs to leave out, it returns 30 candidates with their plots and best passages. It runs locally and in tests (spec §6 step 3, §11).

**Blocked by:** 02: Plot index and test searches

**Status:** ready-for-agent

- [ ] The request takes the description (3–300 characters), decade, genre, language, "Hidden gems" and the TMDB IDs to leave out. Unknown fields are refused. The secret is checked first, as in `/v1/recommendations`.
- [ ] Each candidate has its TMDB ID, title, year, plot, best passage, article link and score. The response names the index version, and `/health` reports it too.
- [ ] A filter combination with no films returns an empty list, not an error.
- [ ] The API stays stateless and has no Gemini or TMDB key. It never logs descriptions.
- [ ] `/v1/recommendations` behaves as before, and its tests pass unchanged.
- [ ] Tests use a tiny index and don't download the embedding model in CI.
- [ ] The site spec's §7 and §15 (rule 2) and ADR 0003 describe the second endpoint.
