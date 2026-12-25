# 11: Retire the draft app

**What to build:** The movie site is the only place to search by plot, and the draft app costs nothing (spec §10 step 6).

**Blocked by:** 06: Owner actions on Plot matches; 08: Gemini picks the 15 and explains them; 09: Example searches that cost nothing; 10: Monthly index updates

**Status:** ready-for-human

**Owner steps (manual):** find where kburkin-movie-search.app is hosted, shut it down, turn off the domain's automatic renewal and delete the draft app's own Gemini and TMDB keys.

- [ ] The Owner has used `/search` for a while and agrees the draft can go.
- [ ] The draft's README links to the new page and says it is retired. Then the repo is archived, not deleted.
- [ ] The address no longer serves the draft, and no hosting or domain charge is left.
- [ ] This repo's README describes Plot search: how it works, how to run it locally, its limits, and the Wikipedia and Gemini setup.
- [ ] After a month live, Neon's compute hours, Cloud Run's cost and Gemini's usage in AI Studio are checked against the free limits and recorded here.
