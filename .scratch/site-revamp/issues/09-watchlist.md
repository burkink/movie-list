# 09: Watchlist

**What to build:** The Owner can **Save** any search result to the Watchlist. A Watchlist section, visible only to the Owner, sits between 01 Recommendations and 02 Watched and shows saved Films as cards with **Mark watched** (opens the same form as adding a Watched film) and **Remove**. Visitors never see the Watchlist (spec §4, §5.3).

**Blocked by:** 08: ⌘K search and add / edit / remove a Watched film

**Status:** ready-for-agent

- [ ] Search results offer Save next to Watched. Films already on the Watchlist show a "Saved" badge with Mark watched and Remove.
- [ ] Mark watched turns the Watchlist entry into a Watched film in place (no duplicate rows), with Liked, date and comment.
- [ ] The Watchlist section renders only for the Owner. Visitor HTML and queries never include Watchlist entries.
- [ ] Watchlist entries can't carry Liked or a watch date (enforced by the database check).
- [ ] Tests cover the status transitions: save, remove, watchlist → watched, and that saving an already-watched Film is refused.
