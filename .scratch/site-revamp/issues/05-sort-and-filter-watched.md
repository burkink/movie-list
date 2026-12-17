# 05: Sort and filter the Watched list

**What to build:** On the `/watched` page, a Visitor can sort the Watched list by recently watched, year or title, and narrow it with filter chips for Liked only, decade and genre. The current sort and filters live in the URL, so a filtered view can be shared and survives a reload. Infinite scroll keeps working within the filtered set (spec §4).

**Blocked by:** 04: Import the 700 films and show them in 02 Watched

**Status:** resolved

- [x] The sort control offers recently watched (default), year (newest first) and title (A–Z).
- [x] The chips are 👍 only (toggle), decade (single choice, from the decades present) and genre (single choice, from the genres present). The chips combine.
- [x] Changing sort or filters updates the URL query and resets the scroll to the first page. Opening such a URL renders the same view on the server.
- [x] Each filter combination shows an accurate count, and an empty result shows a friendly empty state.
- [x] Tests cover the query building for each sort and filter combination.

## Comments

- 2026-12-17: The full Watched list moved from the main page to `/watched`, and the main page now shows only two rows of recent films. Sort and filter controls belong on `/watched`, and the URL query is `/watched?sort=…`.
- 2026-12-17: Built as link chips (no client JS), with sort and filters in the URL and a sort-aware keyset cursor. PGlite tests page through 27 sort and filter combinations at 5 page sizes against a JS reference. Checked in the browser against dev data: Drama gives 435 films and scrolls to all 435, Drama + 1990s + liked gives 31, empty combinations show the empty state, and a fresh load of a filtered URL renders the same view. On phones, the active chip moves to the front of its row. The 1890s decade chip is real data: The Waterer Watered (1895).
- 2026-12-17: Merged as PR #76 (c4b4494). On production: Drama + year sort gives 435 films, adding 1990s gives 86 and scrolls to all 86, and an empty combination shows the empty state.
