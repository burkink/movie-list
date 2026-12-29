# 06: Owner actions on Plot matches

**What to build:** When logged in, the **Owner** can Save, mark Watched, Snooze or mark Not interested on any **Plot match**, and never sees films they have dismissed (spec §4, §6, §8).

**Blocked by:** 05: Search page for everyone, with limits

**Status:** in progress

- [x] Save, Watched, Not now and Not interested work as on **Recommendation** cards, with Undo, using the existing actions.
- [x] Not interested and actively snoozed films are left out before the 15 are chosen, so the Owner still gets 15. An expired Snooze lets a film back in.
- [x] Dismissing a result removes it from the list at once. Saving it keeps it there with a "Saved" badge.
- [x] Watched and saved films stay in the results with a badge. "Hide watched" hides Watched films without a new search.
- [x] A film dismissed here also stays out of both recommendation rows, and the other way round.
- [x] Visitors get no Owner controls or data, checked by a test.

## Comments

**Built (2026-12-29)** on the branch `plot-search-06-owner-actions`. Not merged. No database change is needed.

- **Shared code:** the buttons, messages and Undo moved from the recommendation rows to `web/src/components/card-actions.tsx`, and both places use them.
- **Privacy:** the search answer has the same fields for everyone. The Owner's page asks for "Saved" and dismissed states separately, through an action that refuses Visitors.
- **Changes made elsewhere:** the page asks again when it is shown, so a film saved, removed or dismissed on the home page is up to date here.
- **A watched film has no buttons**, because dismissing or saving it is refused. A saved film has no Save button. It can be taken off the Watchlist with Undo or in the Watchlist section.
- **Fixed from ticket 05:** coming back to the page jumped to the top of the results. It now keeps its place.
- **Tried as the Owner** in a browser against the dev database and the live API: every button with Undo, and "Hide watched". After dismissing a film, the same search left it out and still gave 15.
- **Undo always means the last action.** Right after a second action, the message still offered Undo for the first one, here and in the recommendation rows. The browser test found it. A new action now removes the old Undo at once.
