# The Python API only scores recommendations and plot searches, and holds no state

**Changed on 2026-12-28:** the API has a second endpoint, `POST /v1/plot-search` (see the end). The rest of this record is as decided at first.

Next.js reads and writes the database for everything (search, adding films, the watchlist, dismissals, stats). The Python FastAPI service on Cloud Run does one thing: Next.js sends it the Owner's watched IMDb IDs, Liked flags and the IDs to exclude, and it returns a ranked, sampled list of Films. It has no database credentials. We split it this way so the slow-to-wake Python service never blocks ordinary page loads or edits, and so the only code that needs numpy and the ALS model is small and easy to test.

## Considered Options

- **All backend logic in FastAPI, Next.js only renders**: every click would wait on a Cloud Run cold start.
- **API reads and writes Neon itself**: more credentials to manage and harder to test, with nothing gained at this scale.

## Consequences

- Only a Next.js server action can call the API, and it sends a shared secret the API checks.
- The rules for excluding and sampling Films live in the API and are covered by its tests. Next.js only collects the inputs and stores the returned Batch.

## Second endpoint: Plot search

Next.js sends a description, filters and the TMDB IDs to leave out, and the API returns the 30 best-fitting **Films** from the **Plot index** with their plots. It lives here because it needs what this service already has: numpy, a file loaded once at startup, and a shared secret. A second service would mean a second cold start and a second image in the free storage.

The reasons for the split still hold:

- **No state and no credentials.** The API has no database, TMDB or Gemini key. Next.js counts searches against the limits, gets film details and calls Gemini.
- **Nothing kept.** The API never logs a description, and its error answers don't repeat what was sent, because Next.js logs those.
- **Independent.** Without a Plot index, `/v1/plot-search` answers `503` and recommendations work as before.

The cost is a larger image and a slower start, mostly from onnxruntime (80 MB installed).
