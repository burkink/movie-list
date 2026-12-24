# 16: Keep TMDB data under 6 months old

**What to build:** No Film's TMDB details are ever more than 6 months old, as TMDB's terms require. Any Film a Refresh or an add touches is re-fetched if its details are older than 5 months, and a monthly scheduled job re-fetches the rest (spec §15).

**Blocked by:** 04: Import the 700 films and show them in 02 Watched

**Status:** resolved

- [x] Upserting a Film skips the TMDB call when its details are fresh (under 5 months) and re-fetches them otherwise.
- [x] A daily Vercel cron job (was: monthly GitHub Actions) re-fetches Films older than 5 months, politely rate-limited, and reports the count updated and any failures.
- [x] A Film that TMDB no longer returns is logged for the Owner rather than deleted.
- [x] Re-fetching updates details only, never the Owner's Watched film, Watchlist or Dismissal data.
- [x] `CRON_SECRET` is set in Vercel (Production), and a run started from Vercel's Cron Jobs page answers 200.

## Comments

**Where it runs (2026-12-24).** The Owner chose a daily Vercel cron job over the monthly GitHub Actions one. GitHub switches off scheduled workflows in a public repo after 60 days without activity, and the first Film falls due only in May 2027. Vercel also keeps the production database address out of GitHub.

- Vercel keeps logs for 1 hour on Hobby and doesn't retry, so a failed Film simply waits for the next day, and the Owner sees a note on the main page when Films are 2 weeks overdue. A Film TMDB has deleted shows up there too.
- 200 Films a run, 3 at a time, stopping after 10 failures. The ~700 imported Films fall due on the same day, so that takes 4 days.
- Vercel calls `crons` "legacy" with a move to Schedules planned, but Schedules is still in beta and no end date is given.
- Vercel's docs don't say whether deployment protection blocks cron calls. Check with a manual run after the merge, and again after ticket 18 changes the protection.

**Tried on the dev database (2026-12-24).** 230 Films aged to 6 months plus one TMDB doesn't have: the first run updated 199 in 18.5 s, the second the other 31 in 3.5 s, and both reported the missing one. Watched films, the Watchlist and recommendation rows were identical before and after (dev had no Dismissals; a unit test covers those).

**Merged (2026-12-24)** in PR #92 (5542634), after the Owner added `CRON_SECRET`. In production the endpoint answers 401 without the secret, the Owner's note stays hidden, and Vercel lists the job as active, daily at 05:17 UTC. Vercel's dashboard already calls Cron Jobs "deprecated". Moving to Schedules (beta, on all plans) means replacing `crons` with a `schedules` entry in `web/vercel.json` with `"requestMethod": "GET"`; it sends the same `CRON_SECRET` and keeps a run history.

**First production run (2026-12-24).** The Owner started it from Vercel's Cron Jobs page: 200, `{"due":0,"updated":0,"gone":[],"failed":0}`. Deployment protection was on (a logged-out request still gets a 302 to Vercel's login), so it doesn't block cron calls.

**Moved to Vercel Schedules (2026-12-24)** at the Owner's choice, because Vercel is retiring Cron Jobs and Schedules keep a history of runs. Same endpoint, time and `CRON_SECRET`; only `web/vercel.json` changed. `requestMethod` must stay `GET`, since schedules send POST by default. To go back, restore the `crons` entry and remove `schedules` in one change.

**First scheduled-job run (2026-12-24).** After PR #93 (057ee65), one manual run of `refresh-films` in production: Completed in 210 ms, `{"due":0,"updated":0,"gone":[],"failed":0}`. It sends `CRON_SECRET` and gets through deployment protection, and the old cron job is gone.
