# 09: Watchlist

**What to build:** The Owner can **Save** any search result to the Watchlist. A Watchlist section, visible only to the Owner, sits between 01 Recommendations and 02 Watched and shows saved Films as cards with **Mark watched** (opens the same form as adding a Watched film) and **Remove**. Visitors never see the Watchlist (spec §4, §5.3).

**Blocked by:** 08: ⌘K search and add / edit / remove a Watched film

**Status:** resolved

- [x] Search results offer Save next to Watched. Films already on the Watchlist show a "Saved" badge with Mark watched and Remove.
- [x] Mark watched turns the Watchlist entry into a Watched film in place (no duplicate rows), with Liked, date and comment.
- [x] The Watchlist section renders only for the Owner. Visitor HTML and queries never include Watchlist entries.
- [x] Watchlist entries can't carry Liked or a watch date (enforced by the database check).
- [x] Tests cover the status transitions: save, remove, watchlist → watched, and that saving an already-watched Film is refused.

## Comments

- 2026-12-18: Built as follows.
  - **Database:** no migration was needed. The check `user_films_watchlist_has_no_verdict` has existed since ticket 02; tests now prove it rejects a Watchlist row with Liked or a date.
  - **Writes** (`lib/watched-mutations.ts`): `saveToWatchlist`, `removeFromWatchlist` and `fetchWatchlist`. Saving never touches an existing row, so a Watched film can't go back to the Watchlist. Remove deletes only Watchlist rows. Mark watched is ticket 08's `addWatched`, which already flips a Watchlist row to watched in place.
  - **Server actions:** `saveFilm`, `unsaveFilm` and `getWatchlist`, all behind `requireOwner()`.
    - Saving a Watched film is refused before TMDB is called.
    - Saving stores the TMDB details and updates the film page's cache tag.
    - Remove changes no cache, because nothing public shows the Watchlist.
  - **UI:**
    - The palette has Save and Remove buttons, also on Shift-Enter. They keep the palette open.
    - `WatchlistSection` sits between 01 and 02. It's a client component that renders nothing without a session and loads through `getWatchlist()`, so `/` stays static and the same for everyone.
    - Mark watched on a card opens `MarkWatchedForm`, now shared with the palette. Saving, removing and marking watched update the section in place.
  - **Checked in the browser against dev data:**
    - ⇧Enter on a watched film did nothing.
    - ⇧Enter saved *Past Lives* (2022) and a click on Save saved *Perfect Days*. Both showed "Saved · Mark watched · Remove" and appeared in the section at once.
    - Mark watched on *Past Lives* opened the form with today's date. On submit it moved from the Watchlist to the top of 02 Watched (696 films), as one row.
    - Remove on *Perfect Days* emptied the section.
    - Afterwards I removed *Past Lives* from Watched. The dev data is back to 695 Watched films and no Watchlist rows.
    - Visitor HTML for `/`, `/watched` and `/stats` has no Watchlist entries; only the component's name appears in the script payload.
- 2026-12-18: Merged as PR #81 (5ef0e9e). On production, logged in as the Owner: the Watchlist section loads between Recommendations and Watched (empty), and ⌘K results show Mark watched and Save with the ⇧ Enter hint. Nothing was saved during the check.
