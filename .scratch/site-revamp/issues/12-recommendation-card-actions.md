# 12: Save / Not now / Not interested on recommendations

**What to build:** On every Recommendation card, the logged-in Owner can **Save** (adds the Film to the Watchlist), **Not now** (a 90-day Snooze) or **Not interested** (a permanent Dismissal). The card leaves the row at once, and an Undo toast stays for about 10 seconds. A small owner-only "Dismissed" drawer in the Recommendations section lists current Snoozes and Not interested Films and can remove either. Dismissals never change the Taste profile (spec §5.3).

**Blocked by:** 09: Watchlist; 11: New-releases row and Refresh

**Status:** ready-for-agent

- [ ] All three actions are optimistic in the UI and go through `requireOwner()` server actions. Undo restores the previous state exactly.
- [ ] Snoozes expire after 90 days: an expired Snooze no longer excludes the Film from a Refresh.
- [ ] Dismissing a Film that is on the Watchlist, or saving one that is dismissed, resolves cleanly (one state wins, with no orphan rows).
- [ ] The Dismissed drawer is owner-only and shows each Film's kind and, for Snoozes, when it ends.
- [ ] Tests cover each action, Undo, Snooze expiry in the exclusion list, and the Watchlist/Dismissal interplay.
