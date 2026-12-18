# 11: New-releases row and Refresh

**What to build:** The first end-to-end recommendation path, with no ML involved. Section 01 shows a **New releases** row of 12 Films released in 2024 or later, picked from Films similar to the Owner's recent Liked films, with "refreshed X ago". The logged-in Owner sees a **Refresh** button. It puts the row into a card-shaped loading state, builds a new Batch that avoids Watched films, the Watchlist, Dismissals and Recently shown Films, and shows it. Visitors see the current Batch (spec §5.2, §8, ADR 0005).

**Blocked by:** 03: Owner login; 04: Import the 700 films and show them in 02 Watched; 10: Decide on TMDB's ML clause (resolved: risk accepted, spec §15)

**Status:** ready-for-agent

- [ ] Seeds are the 5 most recent Liked Watched films. Candidates come from TMDB's recommendations for each seed. Films released before 2024 and anything excluded are dropped; no other filter applies, and Films without a poster show the placeholder card.
- [ ] Ranking is `seed_hits × vote_average`. Sampling draws 12 from the top 40, weighted, with a seedable random source for tests.
- [ ] Exclusions cover Watched films, the Watchlist, active Snoozes, Not interested, and Films in the last 3 New-releases Batches.
- [ ] Each Refresh stores a Batch and its items, upserts the Films, and keeps only the last 20 Batches per source.
- [ ] The Refresh button is owner-only and refreshes through a `requireOwner()` server action. A failure keeps the previous Batch and shows a toast.
- [ ] Before the first Refresh, the row shows an empty state that invites the Owner to refresh.
- [ ] Tests cover seed selection, exclusions, ranking, sampling with a fixed seed, and pruning.
