# 11: New-releases row and Refresh

**What to build:** The first end-to-end recommendation path, with no ML involved. Section 01 shows a **New releases** row of 12 Films released in 2024 or later, picked from Films similar to the Owner's recent Liked films, with "refreshed X ago". The logged-in Owner sees a **Refresh** button. It puts the row into a card-shaped loading state, builds a new Batch that avoids Watched films, the Watchlist, Dismissals and Recently shown Films, and shows it. Visitors see the current Batch (spec §5.2, §8, ADR 0005).

**Blocked by:** 03: Owner login; 04: Import the 700 films and show them in 02 Watched; 10: Decide on TMDB's ML clause (resolved: risk accepted, spec §15)

**Status:** resolved

- [x] Seeds are the 30 most recent Liked Watched films (was 5; see comments). Candidates come from TMDB's recommendations for each seed. Films released before 2024 and anything excluded are dropped; no other filter applies, and Films without a poster show the placeholder card.
- [x] Ranking is `seed_hits × vote_average`. Sampling draws 12 from the top 40, weighted, with a seedable random source for tests.
- [x] Exclusions cover Watched films, the Watchlist, active Snoozes, Not interested, and Films in the last 3 New-releases Batches.
- [x] Each Refresh stores a Batch and its items, upserts the Films, and keeps only the last 20 Batches per source.
- [x] The Refresh button is owner-only and refreshes through a `requireOwner()` server action. A failure keeps the previous Batch and shows a toast.
- [x] Before the first Refresh, the row shows an empty state that invites the Owner to refresh.
- [x] Tests cover seed selection, exclusions, ranking, sampling with a fixed seed, and pruning.

## Comments

- 2026-12-18: **The Owner chose 30 seeds, with Recently shown as a soft exclusion.**
  - **Why:** measured against the real data, the Owner's 5 most recent likes (mostly older films) gave TMDB only 7 films from 2024 on, fewer than a row, and a second Refresh would have come back empty.

    | Seeds × pages | 2024+ candidates |
    | --- | --- |
    | 5 × 1 | 7 |
    | 5 × 3 | 24 |
    | 10 × 1 | 12 |
    | 20 × 1 | 26 |
    | 30 × 1 | 38 |

  - **Soft Recently shown:** films from the last 3 Batches are left out while enough others exist. Otherwise the best of them fill the row up to 12.
  - **Spec:** §5.2 is updated to match.
- 2026-12-18: Built as follows.
  - **`lib/new-releases.ts`** (pure functions):
    - `rankCandidates` scores films by `seed_hits × vote_average`. A seed counts once per film, and ties go to seed hits, then TMDB ID.
    - `sampleWeighted` draws without replacement with weights `exp((s/max − 1)/0.1)`, and `seededRandom` makes the draw repeatable in tests.
    - `pickNewReleases` takes 12 from the top 40 and applies the soft fallback.
  - **`lib/recs-mutations.ts`:**
    - Reads the seeds, the exclusions and the latest Batch, and finds which picked films need details.
    - `storeBatch` inserts the Batch and its items in one statement (a CTE), because the Neon HTTP driver has no transactions.
    - Pruning keeps 20 Batches per source.
  - **`lib/new-releases-refresh.ts`:**
    - Calls TMDB at most 6 at a time.
    - Survives a failing seed, but fails if every seed fails.
    - Fetches full details only for picked films that are missing or older than 5 months.
  - **Refresh action** (`app/actions/recommendations.ts`):
    - Calls `requireOwner()` first.
    - Each row reports its own outcome, ready for ticket 15's For-you row. A failure keeps the previous Batch, and the toast says why.
    - Updates the `recs` cache tag, plus `film-<id>` for newly fetched films.
    - `asOwner` moved to `lib/owner-action.ts`, shared with the Watched actions.
  - **UI** (`components/recommendations.tsx`):
    - A horizontal, snap-scrolling row with 12 card-shaped placeholders while refreshing.
    - "Refreshed X ago" is worked out in the browser, because `/` stays static and cached for days.
    - Empty states: "No picks yet…" for the Owner, "New picks are on their way" for Visitors.
  - **Checked in the browser against dev data:**
    - The empty states showed correctly.
    - Refresh took 3.6 s, with placeholders and a disabled "Refreshing…" button meanwhile, and showed 12 films with "Refreshed just now".
    - A card opened the modal with full details (director, cast, runtime).
    - Three Refreshes gave 36 different films. The fourth had none of the third set's films and filled the rest from older sets.
    - Visitor HTML shows the newest set with "Refreshed on 18 Dec 2026" and no Refresh button.
    - At 375 px there's no page overflow, and the row scrolls on its own.
  - **Not tested in the browser:** the failure toast. Tests cover the failure itself.
- 2026-12-18: Merged as PR #83 (0ee6e46). On production, logged in as the Owner: section 01 shows the Refresh button and the "No picks yet" empty state, and Visitors get "New picks are on their way". The first production Refresh is left to the Owner.
