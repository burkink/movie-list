# 13: Recommendation scoring service (local)

**What to build:** A stateless FastAPI service that runs locally and in tests. Given the Owner's Watched IMDb IDs with Liked flags and a list of TMDB IDs to exclude, it returns 12 Films for the **For-you row**, ranked and sampled from the top of the ALS scores, with the model version. The existing ALS code moves into the `ml` workspace member and becomes a package with separate training and scoring parts, so the service doesn't need the training libraries (spec §5.1, §7, ADR 0003).

**Blocked by:** 01: Switch Python tooling to uv and ruff

**Status:** ready-for-agent

- [ ] Training code (MovieLens loading, ALS fit) moves from the legacy scripts into the `ml` package, and its existing tests come along. Training no longer forces a retrain on every run.
- [ ] Training exports item factors, the MovieLens ↔ IMDb ↔ TMDB ID map and model metadata (version, hyperparameters, data cutoff) as plain files.
- [ ] Scoring folds the Owner into the model using numpy only (Liked = 4.5, not Liked = 3.0). A test shows it matches `implicit`'s recalculated user vector on a fixture model.
- [ ] Scoring excludes matched Watched films and the excluded TMDB IDs, keeps the top `pool_size`, and samples `n` with temperature-weighted probabilities. An optional seed makes it deterministic. It never returns duplicates or excluded IDs.
- [ ] The `api` workspace member serves `POST /v1/recommendations` and `GET /healthz`. It returns 401 for a missing or wrong bearer secret, and 422 for an invalid body or when no Watched film matches MovieLens.
- [ ] The API tests run on a tiny fixture model with no MovieLens download, in CI.
