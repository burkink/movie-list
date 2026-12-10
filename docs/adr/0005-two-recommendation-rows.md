# Two recommendation rows: ALS for the catalogue, TMDB for new releases

The For-you row comes from ALS trained on MovieLens, which ends in 2023, so it can never recommend a newer film, and the Owner's recent watches of new films don't shape their Taste profile. Rather than blend two scores that can't be compared, we show a second New-releases row that asks TMDB for films similar to the Owner's most recent Liked films, keeping only those released in 2024 or later. Both rows share the same Refresh, Save, Snooze and Not interested actions.

## Considered Options

- **Accept the gap**: the Owner watches many recent releases, so the site would feel stale.
- **One blended list**: ALS scores and TMDB similarity aren't on the same scale, so the blend would need ongoing tuning.

## Consequences

- The New-releases row needs no ML and runs in Next.js. If the Python API is down, that row still refreshes.
- When a newer MovieLens release comes out, retraining moves the cutoff forward, and the New-releases year filter should move with it.
