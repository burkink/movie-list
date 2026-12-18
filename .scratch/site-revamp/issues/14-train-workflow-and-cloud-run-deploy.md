# 14: Train-model workflow and Cloud Run deploy

**What to build:** The Owner runs a **Train model** GitHub Actions workflow by hand. It downloads ml-32m, trains ALS, publishes a private model image and deploys the recommendations API to Cloud Run with it. Separately, a push to `main` that touches the API redeploys it with the latest model. After either, the API's health endpoint reports the expected model version (spec §8, §9, ADR 0004).

**Blocked by:** 13: Recommendation scoring service (local)

**Status:** ready-for-human

**Owner setup (manual):** create the Google Cloud project with a billing account, a $1 budget alert and the Artifact Registry repository in `us-east1`. Set up Workload Identity Federation for this GitHub repo with a deploy service account. Add the GitHub secrets and variables listed in spec §10. Choose the `REC_API_SECRET` value.

- [ ] The training workflow is triggered manually only. It caches the ml-32m download, trains with today's hyperparameters, and builds a model image containing only the exported files, tagged with dataset, date and commit.
- [ ] Training reads only the MovieLens files: no TMDB content is used to train, validate or tune the model (spec §15, ticket 10).
- [ ] The API image builds on a slim Python base, takes its model files from the current model image, and installs only the scoring dependencies.
- [ ] The deploy workflow runs on API changes to `main` and after training. It sets min instances 0, max 1, 1 GiB memory and the secret as an environment variable, then smoke-checks `/healthz`.
- [ ] GitHub authenticates to Google Cloud through Workload Identity Federation; no JSON key exists anywhere.
- [ ] Artifact Registry cleanup policies keep the latest 2 tags per image, and total storage stays under the 0.5 GB free tier.
- [ ] Cold start to the first successful `/v1/recommendations` response is measured and recorded in this ticket's comments.
