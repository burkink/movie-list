# 10: Decide on TMDB's ML clause

**What to build:** A recorded decision on whether this site may use TMDB data next to an ML recommender. TMDB's terms forbid using its content "in connection with … a machine learning (ML) or artificial intelligence (AI) based Application". The ALS model trains only on MovieLens, and TMDB data is used only for display and TMDB's own recommendations, but the wording is broad (spec §15).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The Owner either accepts the risk for a non-commercial personal site, or asks TMDB (their developer forum) and records the answer.
- [x] The decision and its reasoning replace the "open" risk row in spec §15. If the answer is "not allowed", tickets 11 and 15 are revisited before they start.

## Comments

- 2026-12-18: **Decision: the Owner accepts the risk.**
  - **Terms** (last updated 20 Oct 2023):
    - §1.C bans using TMDB content "in connection with, including for training" an ML or AI application, with no non-commercial exemption.
    - §2.A counts training or validating a model on TMDB content as commercial use.
  - **TMDB staff:** on 6 Nov 2026, Travis Bell (TMDB staff) answered a forum question about an app that sends ratings to Gemini and then fetches TMDB data for the titles it returns: "That should be fine". He said the terms are about not using TMDB to train AI models. He had said earlier in the thread that use is free while it earns no revenue. Source: https://www.themoviedb.org/talk/6ac52980139e3595c9d6817c
  - **Unanswered:** two similar questions have had no staff answer for two to five months (https://www.themoviedb.org/talk/6ad3e660b0a1e2c1f6d82724, https://www.themoviedb.org/talk/6a6b5d6294c72c196ed053c3), so a ruling of our own could take a long time.
  - **This site matches the case staff approved:** ALS trains on MovieLens only, matching goes through MovieLens's `links.csv`, TMDB data is only displayed, and New releases uses TMDB's own recommendations.
  - **Rules recorded in spec §15:**
    - No training, validating or tuning on TMDB content, and no TMDB fields as model features.
    - The API receives only IMDb IDs and Liked verdicts.
    - No revenue.
  - **Tickets 11 and 15 are unblocked as written.** Ticket 14 gained a check that training reads MovieLens files only.
