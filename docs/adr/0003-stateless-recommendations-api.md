# The Python API only scores recommendations, and holds no state

Next.js reads and writes the database for everything (search, adding films, the watchlist, dismissals, stats). The Python FastAPI service on Cloud Run does one thing: Next.js sends it the Owner's watched IMDb IDs, Liked flags and the IDs to exclude, and it returns a ranked, sampled list of Films. It has no database credentials. We split it this way so the slow-to-wake Python service never blocks ordinary page loads or edits, and so the only code that needs numpy and the ALS model is small and easy to test.

## Considered Options

- **All backend logic in FastAPI, Next.js only renders**: every click would wait on a Cloud Run cold start.
- **API reads and writes Neon itself**: more credentials to manage and harder to test, with nothing gained at this scale.

## Consequences

- Only a Next.js server action can call the API, and it sends a shared secret the API checks.
- The rules for excluding and sampling Films live in the API and are covered by its tests. Next.js only collects the inputs and stores the returned Batch.
