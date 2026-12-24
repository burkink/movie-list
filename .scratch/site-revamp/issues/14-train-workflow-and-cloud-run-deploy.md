# 14: Train-model workflow and Cloud Run deploy

**What to build:** The Owner runs a **Train model** GitHub Actions workflow by hand. It downloads ml-32m, trains ALS, publishes a private model image and deploys the recommendations API to Cloud Run with it. Separately, a push to `main` that touches the API redeploys it with the latest model. After either, the API's health endpoint reports the expected model version (spec §8, §9, ADR 0004).

**Blocked by:** 13: Recommendation scoring service (local)

**Status:** in progress; the code is merged and the Owner setup is done, the first successful training run is still to do

**Owner setup (manual):** create the Google Cloud project with a billing account, a $1 budget alert and the Artifact Registry repository in `us-east1`. Set up Workload Identity Federation for this GitHub repo with a deploy service account. Add the GitHub secrets and variables listed in spec §10. Choose the `REC_API_SECRET` value.

- [ ] The training workflow is triggered manually only. It caches the ml-32m download, trains with today's hyperparameters, and builds a model image containing only the exported files, tagged with dataset, date and commit.
- [x] Training reads only the MovieLens files: no TMDB content is used to train, validate or tune the model (spec §15, ticket 10).
- [x] The API image builds on a slim Python base, takes its model files from the current model image, and installs only the scoring dependencies.
- [ ] The deploy workflow runs on API changes to `main` and after training. It sets min instances 0, max 1, 1 GiB memory and the secret as an environment variable, then smoke-checks `/health`.
- [ ] GitHub authenticates to Google Cloud through Workload Identity Federation; no JSON key exists anywhere.
- [ ] Artifact Registry cleanup policies keep the latest 2 tags per image, and total storage stays under the 0.5 GB free tier.
- [ ] Cold start to the first successful `/v1/recommendations` response is measured and recorded in this ticket's comments.

## Comments

**Built (2026-12-22).** The unticked boxes need Google Cloud, so they wait for the Owner setup and the first run.

- `ml/Dockerfile.model` (the three exported files, `FROM scratch`) and `api/Dockerfile` (slim Python, scoring packages only, non-root). `api/Dockerfile.dockerignore` is an allowlist, so `.env` files and data never enter the build.
- `.github/workflows/train-model.yml`: manual only, checks the MovieLens checksum, trains, pushes the model image and calls the deploy workflow.
- `.github/workflows/deploy-api.yml`: runs on API changes to `main`, after training, or by hand with a model tag (which is also how to roll a model back, while its image is one of the 2 kept).
- `scripts/setup_gcp.sh`: walks the Owner through the setup in 8 stages, and can be re-run.

**Decisions made here (in spec §7, §8, §10):**

- The health endpoint is `/health`, not `/healthz`: Cloud Run reserves some paths ending in `z`.
- The project ID, identity provider and service account are GitHub variables, since they aren't secret and a job condition can only read variables. `REC_API_SECRET` is the only secret.
- Only this repository (by its numeric ID) on `main` can sign in to Google Cloud. The API runs as a service account with no roles.
- The Cloud Run URL accepts anonymous requests, because Vercel has no Google identity. The API checks the bearer secret itself.
- Images are pushed without build attestations, which the registry would count as extra versions against "keep the latest 2".

**Checked locally, not on Google Cloud:** actionlint and shellcheck; both images build. With Cloud Run's limits (1 CPU, 1 GiB), the container answered its first recommendations request 1.3-1.5 s after starting and used 81 MB. The deploy workflow's own scripts were run against that container and a fake `docker`: the smoke check passes, and fails on a wrong version or secret; a missing model image skips a push deploy and fails a manual one. The setup script was run twice against fake `gcloud` and `gh` commands: everything is created once, and the second run creates nothing.

**Cold start on Cloud Run:** to be measured after the first deploy.

**First run (2026-12-24).** The Owner ran the setup script and [PR #88](https://github.com/burkink/movie-list/pull/88) is merged. The first Train model run failed at the MovieLens download, before any training:

- The server's certificate chains to emSign Root CA - G1. Browsers are phasing that authority out, and Ubuntu's `ca-certificates` blacklisted it on 2026-11-30 ([LP #2174409](https://bugs.launchpad.net/ubuntu/+source/ca-certificates/+bug/2174409)), so `curl` on GitHub's Ubuntu machine refuses it.
- The Owner agreed to skip the certificate check for this one download and check the file against a SHA-256 saved in the workflow, before it is unpacked. The hash is of the copy downloaded in July 2026, whose MD5 matches the one MovieLens publishes.
- The server's current certificate expires on 2027-01-25. Once its replacement is trusted by Ubuntu, `--insecure` can go; the SHA-256 check should stay.
