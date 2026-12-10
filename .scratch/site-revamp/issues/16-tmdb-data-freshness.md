# 16: Keep TMDB data under 6 months old

**What to build:** No Film's TMDB details are ever more than 6 months old, as TMDB's terms require. Any Film a Refresh or an add touches is re-fetched if its details are older than 5 months, and a monthly scheduled job re-fetches the rest (spec §15).

**Blocked by:** 04: Import the 700 films and show them in 02 Watched

**Status:** ready-for-agent

- [ ] Upserting a Film skips the TMDB call when its details are fresh (under 5 months) and re-fetches them otherwise.
- [ ] A monthly GitHub Actions job re-fetches every Film older than 5 months, politely rate-limited, and reports the count updated and any failures.
- [ ] A Film that TMDB no longer returns is logged for the Owner rather than deleted.
- [ ] Re-fetching updates details only, never the Owner's Watched film, Watchlist or Dismissal data.
