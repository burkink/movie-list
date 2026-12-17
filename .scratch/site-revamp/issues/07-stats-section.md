# 07: 03 Stats

**What to build:** A Visitor sees section 03 with four charts styled to the theme: Films watched per month (with a note that dated history starts in April 2025), genre mix, release decades and top directors. The last three show the Liked share alongside counts (spec §6.3).

**Blocked by:** 04: Import the 700 films and show them in 02 Watched

**Status:** resolved

- [x] Each chart reads from a database view added by a migration, not from ad-hoc queries in components.
- [x] Charts follow the dark/light theme and stay readable on mobile.
- [x] Numbers match a manual check against the migrated data (e.g. total Watched films, count for one genre, count for one director).
- [x] The Stats data refreshes when the Owner changes Watched films (wired up in ticket 08 via cache revalidation; until then it is rendered at build or request time).

## Comments

- 2026-12-17: Four views (`stats_watched_per_month`, `stats_genres`, `stats_decades`, `stats_directors`) are created by the hand-written migration `0002_stats_views.sql`. Each keeps `user_id`, and the app filters to the Owner. The monthly view also counts Liked films, so all four charts share one encoding: the bar is every Watched film, and the Liked ones sit at its base in the stronger shade of one blue ramp. That pair passes the palette checks (ordinal, at least 2:1 against both backgrounds). The charts are plain server-rendered HTML and CSS rather than Observable Plot or Recharts, so the page stays static and ships no chart JavaScript. Hover shows the numbers, screen readers get one sentence per bar, and every chart has a "Show the numbers" table.
  - **Manual check on dev data:** the views match direct table counts. There are 695 Watched films, 219 Liked and 85 dated. Drama has 435 (147 Liked). The top director (Martin Scorsese) has 13. The monthly counts add up to the 85 dated films.
  - **Data note:** two films carry dates before April 2025 (Dec 2019 and Mar 2025). The chart starts at April 2025 as the spec says, and its note counts those 2 as left out.
  - **Refresh:** the data is cached with tags `watched` and `stats`. Ticket 08 revalidates them when the Owner edits films. Until then the cache lifetime is a day.
- 2026-12-17: Production migrated: the four views exist, with 85 dated films and Drama 435, matching dev. Merged as PR #78 (f09eaf0). On production, all four charts render: 21 months, 19 genres, 14 decades and 10 directors, with no sideways scroll.
- 2026-12-17: Moved to its own page at the Owner's request. The charts now live on `/stats`, the header's Stats link opens it, and the main page no longer has section 03.
