# 05: Sort and filter the Watched list

**What to build:** On the `/watched` page, a Visitor can sort the Watched list by recently watched, year or title, and narrow it with filter chips for Liked only, decade and genre. The current sort and filters live in the URL, so a filtered view can be shared and survives a reload. Infinite scroll keeps working within the filtered set (spec §4).

**Blocked by:** 04: Import the 700 films and show them in 02 Watched

**Status:** ready-for-agent

- [ ] The sort control offers recently watched (default), year (newest first) and title (A–Z).
- [ ] The chips are 👍 only (toggle), decade (single choice, from the decades present) and genre (single choice, from the genres present). The chips combine.
- [ ] Changing sort or filters updates the URL query and resets the scroll to the first page. Opening such a URL renders the same view on the server.
- [ ] Each filter combination shows an accurate count, and an empty result shows a friendly empty state.
- [ ] Tests cover the query building for each sort and filter combination.

## Comments

- 2026-12-17: The full Watched list moved from the main page to `/watched`, and the main page now shows only two rows of recent films. Sort and filter controls belong on `/watched`, and the URL query is `/watched?sort=…`.
