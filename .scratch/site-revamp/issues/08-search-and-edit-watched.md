# 08: ⌘K search and add / edit / remove a Watched film

**What to build:** The logged-in Owner opens a search palette (nav button or ⌘K / Ctrl-K), types a title and sees TMDB results with poster or placeholder, title and year. Results the Owner has already watched are marked and offer Edit. Any other result can be marked **Watched** with Liked, a date defaulting to today and an optional comment. Once saved, the Film appears at the top of 02 Watched and the stats update. On Watched cards the Owner can edit or remove an entry. Visitors never see search (spec §4, §8).

**Blocked by:** 03: Owner login; 04: Import the 700 films and show them in 02 Watched

**Status:** ready-for-agent

- [ ] The palette is owner-only and keyboard-first (arrow keys, Enter, Esc). Search calls TMDB through a server action, debounced at about 250 ms, with the TMDB token kept on the server.
- [ ] Adding a Film upserts its TMDB details (with credits and videos) and creates the Watched film. All mutations go through `requireOwner()`.
- [ ] Edit changes Liked, watch date and comment. Remove deletes the Watched film after a confirmation.
- [ ] After any change, the public page, the Watched list and the stats show the new state on the next request (cache revalidation). The Owner sees it immediately.
- [ ] Adding a Film that is already watched opens Edit instead of creating a duplicate.
- [ ] Tests cover the server actions: Owner-only, upsert behaviour, and no duplicates.
