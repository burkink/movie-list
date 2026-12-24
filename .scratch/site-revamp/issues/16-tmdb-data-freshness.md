# 16: Keep TMDB data under 6 months old

**What to build:** No Film's TMDB details are ever more than 6 months old, as TMDB's terms require. Any Film a Refresh or an add touches is re-fetched if its details are older than 5 months, and a monthly scheduled job re-fetches the rest (spec §15).

**Blocked by:** 04: Import the 700 films and show them in 02 Watched

**Status:** in review; `CRON_SECRET` is still to be added in Vercel

- [x] Upserting a Film skips the TMDB call when its details are fresh (under 5 months) and re-fetches them otherwise.
- [x] A daily Vercel cron job (was: monthly GitHub Actions) re-fetches Films older than 5 months, politely rate-limited, and reports the count updated and any failures.
- [x] A Film that TMDB no longer returns is logged for the Owner rather than deleted.
- [x] Re-fetching updates details only, never the Owner's Watched film, Watchlist or Dismissal data.
- [ ] `CRON_SECRET` is set in Vercel (Production), and a run started from Vercel's Cron Jobs page answers 200.

## Comments

**Where it runs (2026-12-24).** The Owner chose a daily Vercel cron job over the monthly GitHub Actions one. GitHub switches off scheduled workflows in a public repo after 60 days without activity, and the first Film falls due only in May 2027. Vercel also keeps the production database address out of GitHub.

- Vercel keeps logs for 1 hour on Hobby and doesn't retry, so a failed Film simply waits for the next day, and the Owner sees a note on the main page when Films are 2 weeks overdue. A Film TMDB has deleted shows up there too.
- 200 Films a run, 3 at a time, stopping after 10 failures. The ~700 imported Films fall due on the same day, so that takes 4 days.
- Vercel calls `crons` "legacy" with a move to Schedules planned, but Schedules is still in beta and no end date is given.
- Vercel's docs don't say whether deployment protection blocks cron calls. Check with a manual run after the merge, and again after ticket 18 changes the protection.

**Tried on the dev database (2026-12-24).** 230 Films aged to 6 months plus one TMDB doesn't have: the first run updated 199 in 18.5 s, the second the other 31 in 3.5 s, and both reported the missing one. Watched films, the Watchlist and recommendation rows were identical before and after (dev had no Dismissals; a unit test covers those).
