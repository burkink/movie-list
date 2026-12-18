# 15: For-you row

**What to build:** Section 01 shows a **For you** row above New releases. Refresh now updates both rows in parallel, each with its own loading state and "refreshed X ago", and each row updates as soon as it's ready. For you is built by sending the Owner's Watched films and exclusions to the Cloud Run API and storing the 12 returned Films as a Batch, with TMDB details filled in. If the API fails or times out, For you keeps its previous Batch, a toast explains why, and New releases still refreshes (spec §4, §5.1, §8).

**Blocked by:** 10: Decide on TMDB's ML clause (resolved: risk accepted, spec §15); 11: New-releases row and Refresh; 14: Train-model workflow and Cloud Run deploy

**Status:** ready-for-agent

- [ ] The server action builds the request from Neon: Watched IMDb IDs with Liked, plus exclusions (Watched, Watchlist, active Snoozes, Not interested, and the last 3 For-you Batches). It calls the API with the shared secret and a 60 s timeout.
- [ ] Returned Films are upserted with TMDB details and stored as a For-you Batch with the model version. Nothing is filtered after scoring, and Films without a poster show the placeholder card.
- [ ] Both rows refresh in parallel, and a failure in one never blocks the other.
- [ ] Save / Not now / Not interested work on For-you cards exactly as on New-releases cards.
- [ ] `REC_API_URL` and `REC_API_SECRET` are configured in Vercel, and the API is never called from the browser.
- [ ] Tests cover request building and exclusions, failure and timeout handling (previous Batch kept), and pruning.
