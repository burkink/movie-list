# 06: Owner actions on Plot matches

**What to build:** When logged in, the **Owner** can Save, mark Watched, Snooze or mark Not interested on any **Plot match**, and never sees films they have dismissed (spec §4, §6, §8).

**Blocked by:** 05: Search page for everyone, with limits

**Status:** ready-for-agent

- [ ] Save, Watched, Not now and Not interested work as on **Recommendation** cards, with Undo, using the existing actions.
- [ ] Not interested and actively snoozed films are left out before the 15 are chosen, so the Owner still gets 15. An expired Snooze lets a film back in.
- [ ] Dismissing a result removes it from the list at once. Saving it keeps it there with a "Saved" badge.
- [ ] Watched and saved films stay in the results with a badge. "Hide watched" hides Watched films without a new search.
- [ ] A film dismissed here also stays out of both recommendation rows, and the other way round.
- [ ] Visitors get no Owner controls or data, checked by a test.
