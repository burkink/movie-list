# 13: Recommendation scoring service (local)

**What to build:** A stateless FastAPI service that runs locally and in tests. Given the Owner's Watched IMDb IDs with Liked flags and a list of TMDB IDs to exclude, it returns 12 Films for the **For-you row**, ranked and sampled from the top of the ALS scores, with the model version. The existing ALS code moves into the `ml` workspace member and becomes a package with separate training and scoring parts, so the service doesn't need the training libraries (spec §5.1, §7, ADR 0003).

**Blocked by:** 01: Switch Python tooling to uv and ruff

**Status:** resolved

- [x] Training code (MovieLens loading, ALS fit) moves from the legacy scripts into the `ml` package, and its existing tests come along. Training no longer forces a retrain on every run.
- [x] Training exports item factors, the MovieLens ↔ IMDb ↔ TMDB ID map and model metadata (version, hyperparameters, data cutoff) as plain files.
- [x] Scoring folds the Owner into the model using numpy only (Liked = 4.5, not Liked = 3.0). A test shows it matches `implicit`'s recalculated user vector on a fixture model.
- [x] Scoring excludes matched Watched films and the excluded TMDB IDs, keeps the top `pool_size`, and samples `n` with temperature-weighted probabilities. An optional seed makes it deterministic. It never returns duplicates or excluded IDs.
- [x] The `api` workspace member serves `POST /v1/recommendations` and `GET /healthz`. It returns 401 for a missing or wrong bearer secret, and 422 for an invalid body or when no Watched film matches MovieLens.
- [x] The API tests run on a tiny fixture model with no MovieLens download, in CI.

## Comments

**Built (2026-12-21).**

- `ml/src/movie_recs/scoring.py` (numpy only): loads the exported model, folds the Owner in (Liked = 4.5, not Liked = 3.0), scores every item and samples the For-you picks. `numpy` is the package's only base dependency.
- `ml/src/movie_recs/training.py` (the `train` extra: `implicit`, `polars`, `scipy`): loads `ratings.csv` and `links.csv`, fits ALS (factors 64, reg 0.05, 15 iterations, seed 42) and exports `item_factors.npy`, `items.csv` and `meta.json`. Run it with `uv run python -m movie_recs.training --movielens data/movielens --out models/ml-32m`. It skips training when the export was built from the same files (the md5s in `checksums.txt`) and hyperparameters; `--force` retrains.
- `api/` (package `rec_api`, workspace member): `POST /v1/recommendations` and `GET /healthz`. The model and secret come from `MODEL_DIR` and `REC_API_SECRET` at startup, and the app won't start without the secret. `api/.env.example` lists both.
- Tests: `ml/tests/test_scoring.py` (including the fold-in against `implicit`'s `recalculate_user`, and the top of the pool against `implicit`'s `recommend`), `ml/tests/test_training.py` (ported from the legacy `tests/test_movielens_cf.py`: loading, the matrix, the ID map, export and the skip), and `api/tests/test_api.py` on a 40-item fixture model. CI runs them with a 65% coverage gate; coverage is 98%.
- The legacy `scripts/recommendation/` and `scripts/generate_recommendations.py` stay until cutover (ticket 18), since the Streamlit app still uses them.

**Decisions made here (in spec §5.1, §7, §8, §11):**

- The ID map is `items.csv`, not `items.parquet`, so scoring needs no parquet library.
- "Normalised scores" means divided by the largest absolute score in the pool, the same as the New-releases row.
- Items with no TMDB ID are skipped, and when several MovieLens items share a TMDB ID only the best one is kept, so a Batch never repeats a Film.
- The secret is checked before the body, so an unauthenticated request always gets 401. Body limits: `n` 1–50, `pool_size` 1–1000 and at least `n`, `temperature` above 0, `seed` not negative, `watched` not empty, no unknown fields. Fewer than `n` candidates left returns what is left.

**Checked:** ruff check and format, 53 ml and api tests, and the 37 legacy tests. A real run on ml-32m took about 2 minutes and 2 GB of memory and exported 84,432 items (`ml-32m-2026-12-21-f4727a7`, data cutoff 2023-10-13); a second run skipped training in under a second. The local API, sent the dev DB's 695 Watched films (219 Liked) and 695 exclusions: 666 matched, 12 Films with no duplicates or excluded IDs, 74 ms per request, about 150 MB of memory. Three seeds gave three different sets. 401 without the secret, 422 for a bad body and for no match.

**Merged (2026-12-21)** in PR #87 (0e0fbdd). CI ran the 53 ml and api tests (coverage 97%). The site itself didn't change; the production deploy succeeded.
