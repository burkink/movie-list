# 07: 03 Stats

**What to build:** A Visitor sees section 03 with four charts styled to the theme: Films watched per month (with a note that dated history starts in April 2025), genre mix, release decades and top directors. The last three show the Liked share alongside counts (spec §6.3).

**Blocked by:** 04: Import the 700 films and show them in 02 Watched

**Status:** ready-for-agent

- [ ] Each chart reads from a database view added by a migration, not from ad-hoc queries in components.
- [ ] Charts follow the dark/light theme and stay readable on mobile.
- [ ] Numbers match a manual check against the migrated data (e.g. total Watched films, count for one genre, count for one director).
- [ ] The Stats data refreshes when the Owner changes Watched films (wired up in ticket 08 via cache revalidation; until then it is rendered at build or request time).
