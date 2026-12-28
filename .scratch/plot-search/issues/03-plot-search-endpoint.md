# 03: Plot search endpoint (local)

**What to build:** `POST /v1/plot-search` in the existing API. Given a description, optional filters and TMDB IDs to leave out, it returns 30 candidates with their plots and best passages. It runs locally and in tests (spec §6 step 3, §11).

**Blocked by:** 02: Plot index and test searches

**Status:** in review

- [x] The request takes the description (3–300 characters), decade, genre, language, "Hidden gems" and the TMDB IDs to leave out. Unknown fields are refused. The secret is checked first, as in `/v1/recommendations`.
- [x] Each candidate has its TMDB ID, title, year, plot, best passage, article link and score. The response names the index version, and `/health` reports it too.
- [x] A filter combination with no films returns an empty list, not an error.
- [x] The API stays stateless and has no Gemini or TMDB key. It never logs descriptions.
- [x] `/v1/recommendations` behaves as before, and its tests pass unchanged.
- [x] Tests use a tiny index and don't download the embedding model in CI.
- [x] The site spec's §7 and §15 (rule 2) and ADR 0003 describe the second endpoint.

## Comments

**Built (2026-12-28)** on the branch `plot-search-03-endpoint`. To run it with the index from ticket 02:

```bash
REC_API_SECRET=dev MODEL_DIR=models/ml-32m PLOT_INDEX_DIR=data/plot-search/index/bge-small-en-v1.5 EMBEDDING_MODEL_DIR=data/plot-search/models/bge-small-en-v1.5 uv run uvicorn rec_api.app:app --port 8080
```

The contract is in the [site spec §7](../../site-revamp/spec.md).

- **The index is optional for now.** Merging this redeploys the API, but the index only goes online in ticket 04. Until then `/v1/plot-search` answers `503` there, `/health` has no `plot_index_version`, and recommendations work as before. **Ticket 04 must set `PLOT_INDEX_DIR` and `EMBEDDING_MODEL_DIR` in the image.** A deploy that forgets them wouldn't fail, so the smoke check has to run a plot search.
- **Error answers changed slightly, for `/v1/recommendations` too:** they still say what is wrong, but no longer repeat what was sent. The site logs the start of an error answer, which would have put descriptions in its log. A broken character in a description also crashed the first version, and the crash report held the description. Its tests pass unchanged.
- **Tried over HTTP with the real index on an M1:** the 16 test searches find 23 of 28 expected films, the same as in ticket 02. A search takes 38 ms (median) and 16 at once take 0.3 s. An answer is about 135 kB. The API uses about 395 MB of memory with the recommendation model and the index loaded; Cloud Run gives it 1 GiB.
- **Image:** the packages take 136 MB unpacked, of which onnxruntime is 80 MB. The image's install steps pass outside Docker. The image itself wasn't built, because Docker wasn't running.
- **For ticket 05:** the genres, languages and decades to offer, with film counts, are in the index's `index.json`. The API doesn't return them.
