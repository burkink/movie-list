# 12: Save / Not now / Not interested on recommendations

**What to build:** On every Recommendation card, the logged-in Owner can **Save** (adds the Film to the Watchlist), **Not now** (a 90-day Snooze) or **Not interested** (a permanent Dismissal). The card leaves the row at once, and an Undo toast stays for about 10 seconds. A small owner-only "Dismissed" drawer in the Recommendations section lists current Snoozes and Not interested Films and can remove either. Dismissals never change the Taste profile (spec §5.3).

**Blocked by:** 09: Watchlist; 11: New-releases row and Refresh

**Status:** resolved

- [x] All three actions are optimistic in the UI and go through `requireOwner()` server actions. Undo restores the previous state exactly.
- [x] Snoozes expire after 90 days: an expired Snooze no longer excludes the Film from a Refresh.
- [x] Dismissing a Film that is on the Watchlist, or saving one that is dismissed, resolves cleanly (one state wins, with no orphan rows).
- [x] The Dismissed drawer is owner-only and shows each Film's kind and, for Snoozes, when it ends.
- [x] Tests cover each action, Undo, Snooze expiry in the exclusion list, and the Watchlist/Dismissal interplay.

## Comments

**Built (2026-12-18).**

- `web/src/lib/dismissals.ts`: dismiss, read the state before an action, restore it (Undo), the drawer list, removing a Dismissal, and which of a row's films the Owner has acted on. Each change that touches two tables is one SQL statement, since the Neon HTTP driver has no transactions.
- `saveToWatchlist` now deletes a Dismissal in the same statement, and `addWatched` deletes one too.
- Server actions in `app/actions/recommendations.ts` (`actOnRecommendation`, `undoRecommendationAction`, `getActedOn`, `getDismissed`, `endDismissal`), all through `asOwner`. Undo receives the earlier state back from the browser, so `parsePriorState` checks it strictly.
- The toast takes an optional Undo button and then stays 10 s.

**Decisions made here (in spec §5.3):**

- One state wins: the latest action. Saving a dismissed Film ends its Dismissal; dismissing a saved Film takes it off the Watchlist. A Watched film can't be saved or dismissed ("You've already watched this film.").
- Card actions don't touch any cache tag. Visitors see the whole Batch until the next Refresh; the Owner's view hides the cards they've acted on, and asks the server which ones after load, so the hiding survives a reload. When every card is gone, the row says "You've gone through every pick in this row. Refresh for a new set."
- Card buttons are text buttons under the title (Save / Not now / Not interested), and wrap to two lines on narrow cards.

**Checked:** 164 tests, lint, typecheck, build (`/` still static). In the browser on the dev DB: each action hides the card at once and shows the right toast; Save shows up in the Watchlist and Undo removes it; after a reload the dismissed cards stay hidden; the drawer lists both kinds with the Snooze end date (18 Mar 2027); Remove brings them back; Undo scrolls the card back into view; at 375 px nothing overflows. The Visitor HTML has no card buttons. The dev DB is back to 0 Dismissals and 0 Watchlist rows.

**Merged (2026-12-18)** in PR #84 (f265be7). Production checked read-only: all 12 cards show Save / Not now / Not interested, and the Dismissed drawer opens (empty).

**Added later (2026-12-24): Watched on the cards.** The Owner asked to add already-seen Films straight from the rows. **Watched** opens the same form as the Watchlist's Mark watched, but with an empty date, so Films seen long ago don't count as watched today in the Stats. Adding a Film anywhere on the page takes its card out of the rows, and removing it from Watched brings it back.
