# 04: Publish the index and deploy the API with it

**What to build:** A **Build plot index** GitHub Actions workflow, started by hand. It builds the catalogue and index, runs the test searches, publishes the index as a GitHub Release and deploys the API with it (spec §5.3, §10 step 2).

**Blocked by:** 03: Plot search endpoint (local)

**Status:** in progress

- [ ] Each run publishes one versioned release with the index, its checksum, and the Wikipedia attribution and CC BY-SA licence. It holds no MovieLens or TMDB data.
- [ ] Nothing is published or deployed if the test searches miss the bar.
- [ ] The API image copies in a chosen index version (the latest by default) and the embedding model, and checks the checksum. Nothing is downloaded at startup. Going back to an earlier index is one manual run.
- [ ] Train model and Deploy API still work, and keep the index that is live.
- [ ] The deploy's smoke check also runs one plot search.
- [ ] Recorded in the comments: image size, memory, cold start, time per search and the workflow's run time.
- [ ] Artifact Registry stays under its free 0.5 GB. If it doesn't, only one API version is kept.
- [ ] The measured times are used to redo the Cloud Run estimate for 400 searches a day (spec §12).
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
