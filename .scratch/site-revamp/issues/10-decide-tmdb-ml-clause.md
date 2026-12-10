# 10: Decide on TMDB's ML clause

**What to build:** A recorded decision on whether this site may use TMDB data next to an ML recommender. TMDB's terms forbid using its content "in connection with … a machine learning (ML) or artificial intelligence (AI) based Application". The ALS model trains only on MovieLens, and TMDB data is used only for display and TMDB's own recommendations, but the wording is broad (spec §15).

**Blocked by:** None (can start immediately)

**Status:** ready-for-human

- [ ] The Owner either accepts the risk for a non-commercial personal site, or asks TMDB (their developer forum) and records the answer.
- [ ] The decision and its reasoning replace the "open" risk row in spec §15. If the answer is "not allowed", tickets 11 and 15 are revisited before they start.
