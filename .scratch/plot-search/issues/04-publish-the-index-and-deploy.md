# 04: Publish the index and deploy the API with it

**What to build:** A **Build plot index** GitHub Actions workflow, started by hand. It builds the catalogue and index, runs the test searches, publishes the index as a GitHub Release and deploys the API with it (spec §5.3, §10 step 2).

**Blocked by:** 03: Plot search endpoint (local)

**Status:** in progress

- [x] Each run publishes one versioned release with the index, its checksum, and the Wikipedia attribution and CC BY-SA licence. It holds no MovieLens or TMDB data.
- [x] Nothing is published or deployed if the test searches miss the bar.
- [ ] The API image copies in a chosen index version (the latest by default) and the embedding model, and checks the checksum. Nothing is downloaded at startup. Going back to an earlier index is one manual run.
- [ ] Train model and Deploy API still work, and keep the index that is live.
- [x] The deploy's smoke check also runs one plot search.
- [x] Recorded in the comments: image size, memory, cold start, time per search and the workflow's run time.
- [x] Artifact Registry stays under its free 0.5 GB. If it doesn't, only one API version is kept.
- [x] The measured times are used to redo the Cloud Run estimate for 400 searches a day (spec §12).
- [x] A new ADR records why the Plot index is a public release copied into the API image.

## Comments

**Built (2026-12-29)** on the branch `plot-search-04-publish`. The workflows can only run from `main`, so the other boxes stay open until one real run after merging.

- **Order after merging:** the merge itself deploys nothing, because no index is published yet, and the live API stays as it is. Then the Owner starts **Build plot index**. From then on, every deploy includes an index.
- **Which index a deploy uses:** the live one, read from `/health`, unless a version is given. "Latest by default" alone would have undone a rollback with the next code change. Newest is used when the live API has no index.
- **The embedding model isn't in the release.** The converted file we use states no licence of its own, so the deploy downloads it from its pinned source and checks it.
- **Index versions now include the time** (`2026-12-29-0915-bge-small-en-v1.5`), so two builds on one day don't clash.
- **The smoke check** also compares the index version and searches for "Someone relives the same day", expecting 30 films with *Groundhog Day* among them.

**Tried on an M1 in Docker, with the index from ticket 02 and Cloud Run's limits (1 CPU, 1 GiB):**

| | Result |
| --- | --- |
| Image, compressed (Intel) | 230 MB; it was 132 MB without the index |
| Index release file | 76 MB |
| Start to first answer | 1.4 s |
| Search | 32 ms median, 85 ms at most |
| Memory after 48 searches | 227 MB |
| Test searches | 23 of 28 (82%), the same on Intel and ARM |

The bar is 80%, so **losing one more film stops the build**. New Wikipedia text alone could do that. The run then publishes nothing, and its summary names the films it missed.

The publish, download, index choice and smoke-check scripts were run from the workflow files, with stand-ins for GitHub and Google. A damaged download is refused.

**Still to do after merging:** run **Build plot index**; record the real cold start, time per search, memory, run time and registry size; redo the Cloud Run estimate in spec §12; go back to an earlier index once, when there are two.

**For ticket 10:** GitHub drops caches nobody used for 7 days, so a monthly run reads and embeds everything again. That is free, only slower. Removing old releases must never remove the live one.

**Live since 2026-12-29.** The first [Build plot index run](https://github.com/burkink/movie-list/actions/runs/52471410440) passed at the first try and published [the index](https://github.com/burkink/movie-list/releases/tag/plot-index-2026-12-29-0813-bge-small-en-v1.5): 21,528 films in 88,057 passages.

| | Measured on GitHub and Cloud Run |
| --- | --- |
| Workflow run time | 2 h 14 min: catalogue 56 min, index 76 min, deploy 1 min |
| Image, compressed | 230 MB |
| Index release file | 76 MB |
| Start of a new instance | 7.3 s; versions without the index took 3 to 4 s (M1 in Docker, with the index: 1.4 s) |
| First request after a quiet period | 7.2 s in total, against 0.24 s when awake; Google stopped the idle instance after 15 minutes |
| One plot search | 0.23 s, from the smoke check's single search |
| Memory | 430 MB of 1 GiB; the version without the index used 180 MB |
| Artifact Registry | 386 MB of 500 MB with three API versions, 572 MB with four after the next deploy. The clean-up rule goes back to two, about 440 MB |
| Test searches | 23 of 28 (82%); the five missed films are the same as in ticket 02 |

- **Wikipedia's limit from GitHub:** it answered "429 Too Many Requests" 51 times, about once a minute. The workflow waited as asked each time and lost nothing.
- **Recommendations wake more slowly too.** They run in the same API, so the first one after a quiet period waits about 3 to 4 s longer than before.
- **The bar is still tight.** One more missed film would have stopped this run.

- **Found: ONNX Runtime reports to Microsoft.** Since the index went live, the library that runs the embedding model sends usage data from the API server: machine type, model file name, timings and errors. This is on by default in its official builds. By its documentation and code, search texts aren't among the data. The `plot_search` package now sets `ORT_DISABLE_TELEMETRY=1` before the library loads, which covers the API, the index build and local runs. Tried with the network blocked: with the setting, the library no longer creates its device ID and event files on a Mac, and the device ID warning seen in Cloud Run's log is gone on Linux. Live since the deploy of 2026-12-29 09:59 UTC, whose start-up log no longer shows that warning.

- **Two versions don't share the index in storage**, even when it is the same one, so each new version adds about 185 MB. The earlier estimate of 340 MB was wrong. Between a deploy and the clean-up, storage can go over the free 500 MB; at this size that costs well under a cent.

**Two boxes stay open:**

- **Train model** hasn't run since. It starts the same deploy, without naming an index. [The first code deploy after the build](https://github.com/burkink/movie-list/actions/runs/52496096310) did keep this index.
- Going back to an earlier index needs a second index, so it can be tried after the next build.
