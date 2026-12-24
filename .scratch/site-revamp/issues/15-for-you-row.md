# 15: For-you row

**What to build:** Section 01 shows a **For you** row above New releases. Refresh now updates both rows in parallel, each with its own loading state and "refreshed X ago", and each row updates as soon as it's ready. For you is built by sending the Owner's Watched films and exclusions to the Cloud Run API and storing the 12 returned Films as a Batch, with TMDB details filled in. If the API fails or times out, For you keeps its previous Batch, a toast explains why, and New releases still refreshes (spec §4, §5.1, §8).

**Blocked by:** 10: Decide on TMDB's ML clause (resolved: risk accepted, spec §15); 11: New-releases row and Refresh; 14: Train-model workflow and Cloud Run deploy

**Status:** resolved

- [x] The server action builds the request from Neon: Watched IMDb IDs with Liked, plus exclusions (Watched, Watchlist, active Snoozes, Not interested, and the last 3 For-you Batches). It calls the API with the shared secret and a 60 s timeout.
- [x] Returned Films are upserted with TMDB details and stored as a For-you Batch with the model version. Nothing is filtered after scoring, and Films without a poster show the placeholder card.
- [x] Both rows refresh in parallel, and a failure in one never blocks the other.
- [x] Save / Not now / Not interested work on For-you cards exactly as on New-releases cards.
- [x] `REC_API_URL` and `REC_API_SECRET` are configured in Vercel, and the API is never called from the browser.
- [x] Tests cover request building and exclusions, failure and timeout handling (previous Batch kept), and pruning.

## Comments

**Built (2026-12-24).**

- `web/src/lib/for-you-refresh.ts` builds the request from Neon, and stores the answer as an `als` Batch with the model version. `web/src/lib/rec-api.ts` calls the API with the secret and a 60 s timeout, and turns each failure into a reason the Owner can read.
- `web/src/lib/row-refresh.ts` holds what both rows share: storing TMDB details and `RefreshError`.
- `web/src/app/api/refresh/[row]/route.ts` refreshes one row. The page calls it once per row.

**Decisions made here (in spec §4, §5.1, §6.2):**

- **A route handler instead of a server action.** Next runs a browser's server actions one at a time, so two rows could not refresh in parallel, and Save would wait up to 60 s behind a slow API. The handler calls `requireOwner()` like every action and refuses requests from other sites.
- The endpoint returns the new row, and the page shows it at once without waiting for the page cache.
- A Film TMDB has deleted is left out, instead of failing the whole Refresh. None of 50 sampled recommendations was missing.
- A Watched film with no verdict counts as not Liked.

**Checked** with a production build, the dev database and the live API: 666 of the Owner's 695 Watched films with an IMDb ID match the model. Both rows gave 12 new Films in under 4 s and finished separately. Save, Not now, Not interested and Undo work on For-you cards, and a snoozed card stays hidden after a reload. With an API that never answers, New releases finished in 2.6 s, a Save made meanwhile worked, and after 60.9 s the toast gave the reason and the previous row was still there. A Visitor gets a 403, and neither the API's address nor the secret's name is in the browser's files.

**Merged (2026-12-24)** in PR #91 (1bd56be). The Owner added the two Vercel variables and ran the first Refresh in production: both rows got 12 Films within a second of each other, For you with model `ml-32m-2026-12-24-f680e3a`. Checked read-only: no Film in either row was already watched, saved or dismissed, and the Owner's card actions since then hide those cards.
