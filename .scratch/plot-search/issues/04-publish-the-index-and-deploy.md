# 04: Publish the index and deploy the API with it

**What to build:** A **Build plot index** GitHub Actions workflow, started by hand. It builds the catalogue and index, runs the test searches, publishes the index as a GitHub Release and deploys the API with it (spec §5.3, §10 step 2).

**Blocked by:** 03: Plot search endpoint (local)

**Status:** ready-for-agent

- [ ] Each run publishes one versioned release with the index, its checksum, and the Wikipedia attribution and CC BY-SA licence. It holds no MovieLens or TMDB data.
- [ ] Nothing is published or deployed if the test searches miss the bar.
- [ ] The API image copies in a chosen index version (the latest by default) and the embedding model, and checks the checksum. Nothing is downloaded at startup. Going back to an earlier index is one manual run.
- [ ] Train model and Deploy API still work, and keep the index that is live.
- [ ] The deploy's smoke check also runs one plot search.
- [ ] Recorded in the comments: image size, memory, cold start, time per search and the workflow's run time.
- [ ] Artifact Registry stays under its free 0.5 GB. If it doesn't, only one API version is kept.
- [ ] The measured times are used to redo the Cloud Run estimate for 400 searches a day (spec §12).
- [ ] A new ADR records why the Plot index is a public release copied into the API image.
