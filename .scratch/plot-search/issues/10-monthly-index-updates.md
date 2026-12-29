# 10: Monthly index updates

**What to build:** New films become searchable every month without anyone doing anything, and a bad build never goes live (spec §5.4).

**Blocked by:** 04: Publish the index and deploy the API with it

**Status:** ready-for-human

**Owner setup (manual):** create a fine-grained GitHub token for this repository only, with Actions read and write and nothing else. Add it to Vercel (Production only) and note its expiry date. Don't paste it into a chat, a ticket or a commit.

- [x] A Vercel Schedule starts **Build plot index** on the 1st of each month. The endpoint checks `CRON_SECRET`, like `refresh-films`.
- [x] The workflow stops before publishing if the film count drops by more than 5% or the test searches score worse than the live index. The live version stays.
- [x] The Owner sees a note on the site when the live index is more than 6 weeks old. This covers an expired token, a failed start and a failed build.
- [x] Old releases are removed, keeping the latest three.
- [ ] One scheduled run has published and deployed a new index, and the counts are in the comments.
- [x] The README covers the workflow, the schedule and replacing the token.

## Comments

**Built on 2026-12-29, not live yet.** The last box needs the token and one run started by the schedule.

- **Start:** `/api/cron/build-plot-index`, on the 1st at 01:17 UTC. The build takes 2 to 3 hours, so it is usually done before the examples are prepared at 05:47. If the start fails, the endpoint answers 500 and logs why.
- **The live index is downloaded and scored again**, with the same code and searches as the new one. So a change to the searches doesn't look like a worse index.
- **"Worse" is strict:** one expected film fewer than the live index stops the build. Now that is the same as the 80% bar, because the live index finds 23 of 28 and needs 23.
- **A way around it:** a run by hand can leave the comparison out, for example after a rule that removes many films. The 80% bar always counts.
- **Old releases** are removed only after the deploy has passed its checks, so the new index is live and among the three that stay. After a failed deploy nothing is removed.
- **The note** is above the recommendations on the main page. The site looks at the index version stored with the examples first, and wakes the API only when that one is old.
- **Tried locally:** the workflow's scripts ran with stand-ins for Google and GitHub's release list. The real live index was downloaded, checked and scored: 23 of 28, the same as the index from 2026-12-25. With a pretended 30,000 live films the build stops.
