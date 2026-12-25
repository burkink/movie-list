# 10: Monthly index updates

**What to build:** New films become searchable every month without anyone doing anything, and a bad build never goes live (spec §5.4).

**Blocked by:** 04: Publish the index and deploy the API with it

**Status:** ready-for-human

**Owner setup (manual):** create a fine-grained GitHub token for this repository only, with Actions read and write and nothing else. Add it to Vercel (Production only) and note its expiry date. Don't paste it into a chat, a ticket or a commit.

- [ ] A Vercel Schedule starts **Build plot index** on the 1st of each month. The endpoint checks `CRON_SECRET`, like `refresh-films`.
- [ ] The workflow stops before publishing if the film count drops by more than 5% or the test searches score worse than the live index. The live version stays.
- [ ] The Owner sees a note on the site when the live index is more than 6 weeks old. This covers an expired token, a failed start and a failed build.
- [ ] Old releases are removed, keeping the latest three.
- [ ] One scheduled run has published and deployed a new index, and the counts are in the comments.
- [ ] The README covers the workflow, the schedule and replacing the token.
