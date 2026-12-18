# 08: ⌘K search and add / edit / remove a Watched film

**What to build:** The logged-in Owner opens a search palette (nav button or ⌘K / Ctrl-K), types a title and sees TMDB results with poster or placeholder, title and year. Results the Owner has already watched are marked and offer Edit. Any other result can be marked **Watched** with Liked, a date defaulting to today and an optional comment. Once saved, the Film appears at the top of 02 Watched and the stats update. On Watched cards the Owner can edit or remove an entry. Visitors never see search (spec §4, §8).

**Blocked by:** 03: Owner login; 04: Import the 700 films and show them in 02 Watched

**Status:** resolved

- [x] The palette is owner-only and keyboard-first (arrow keys, Enter, Esc). Search calls TMDB through a server action, debounced at about 250 ms, with the TMDB token kept on the server.
- [x] Adding a Film upserts its TMDB details (with credits and videos) and creates the Watched film. All mutations go through `requireOwner()`.
- [x] Edit changes Liked, watch date and comment. Remove deletes the Watched film after a confirmation.
- [x] After any change, the public page, the Watched list and the stats show the new state on the next request (cache revalidation). The Owner sees it immediately.
- [x] Adding a Film that is already watched opens Edit instead of creating a duplicate.
- [x] Tests cover the server actions: Owner-only, upsert behaviour, and no duplicates.

## Comments

- 2026-12-17: Built as follows.
  - **Server actions** (`app/actions/watched.ts`): every action calls `requireOwner()` first. Writes call `updateTag` for `watched`, `stats` and `film-<id>`, so the Owner sees the change in the same response and Visitors on their next request.
  - **Add:** a Film that is already watched comes back as `exists`, and the palette opens Edit; nothing is fetched or written. Otherwise the action upserts the TMDB details (mapped like the legacy import) and inserts the Watched film. If a Watchlist row exists, it flips to watched in place, in the same statement.
  - **UI:** a client provider in the root layout holds the ⌘K / Ctrl-K palette, the Edit dialog and toasts. It renders nothing for Visitors. The nav gets a Search button and Watched cards get an Edit button, both only with a session. The comment is loaded only when the edit dialog opens.
  - **`/watched` grid:** edits and removals update the loaded cards in place. After an add, the server's fresh first page goes on top, and the cards loaded further down stay.
  - **TMDB credential:** either `TMDB_API_TOKEN` (v4) or `TMDB_API_KEY` (v3) works. Locally it's the v3 key.
  - **Checked in the browser against dev data:**
    - Added *Sorry, Baby* via ⌘K with 👍 and a comment, and it led the main page at once (count 696).
    - Searching again marked it "Watched · 👍", and Enter opened Edit.
    - Unliking it worked.
    - On `/watched` with 96 cards loaded, toggling 👍 on card 61 kept the scroll position and all 96 cards (then I set it back).
    - Removing via the card's Edit button asked for confirmation and dropped the card and the count back to 695.
    - Visitor HTML has no Search button, no Edit buttons and no comment.
- 2026-12-17: Merged as PR #80 (ee49f68), after the Owner added `TMDB_API_KEY` in Vercel. On production, logged in as the Owner: the Search button and 12 card Edit buttons show, ⌘K search returns TMDB results with Love Actually marked "Watched · Edit", and Esc closes the palette (the first Esc clears the search text). No production data was changed during the check.
