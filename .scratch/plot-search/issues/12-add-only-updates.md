# 12: Monthly updates only add new films

**What to build:** The monthly update adds the films the live Plot index doesn't have yet, instead of building everything again (Owner's request, 2026-12-29; spec §5.4).

**Blocked by:** 10: Monthly index updates

**Status:** in progress

- [x] The update starts from the live index. Its films keep their plots, themes and vectors.
- [x] Only articles of films that aren't in the index are read, and only their plots are embedded.
- [x] A full rebuild is still possible by hand.
- [x] Older films that had no usable plot aren't read again.
- [ ] One run on GitHub has added films and deployed the result.

## Comments

**Built on 2026-12-29, not live yet.** Tried for real: the index of 2026-12-25 was extended with what Wikidata and Wikipedia had four days later.

| | From scratch (GitHub, 2026-12-29) | Adding films (M1, 2026-12-29) |
| --- | --- | --- |
| Finding films on Wikidata | 5 min | 7 min |
| Reading Wikipedia | 51 min for 25,878 articles | 8 min for 4,374 articles |
| Embedding | 76 min for 88,057 passages | 3 s for 80 passages |

- **Same result:** 24 films were added. The new index has every film of the live one, which was built from scratch the same day, plus one that has appeared since. Test searches: 23 of 28 in both.
- **The number of Wikipedia languages is updated for films in the index too.** It decides the popularity boost and grows after a release, and Wikidata's answers hold it anyway. 196 films changed in four days.
- **Not picked up without a rebuild:** plots rewritten on Wikipedia, changed genres or years, and films that no longer fit the rules, including new entries on the always-out list. The same goes for changes to how plots, themes or passages are made. A changed embedding model or passage size stops the run with an error.
- The comparison with the live index stays. New films can push an expected film out of the first 30.

**Skipping films without a plot (2026-12-29).** The Owner asked not to read the same plotless films every month.

- **Of the 24 films added above, 20 had never been read before.** They had just reached 10 Wikipedia languages. The other 4 had no usable plot on 25 December and got one within four days. All four are from 2024 or 2026.
- **So the index now lists the plotless films.** Of the 4,350, the 3,831 that are over 3 years old are skipped. The other 519 are read again: recent ones, and 350 without a year, which may not be out yet.
- **Tried for real:** reading Wikipedia took 40 seconds instead of 8 minutes. Finding films on Wikidata still takes 5 to 7 minutes.
- **The first update on GitHub still reads all of them once**, because the live index doesn't have the list yet.
- An older film that gets its plot later is missed until the next rebuild.

**First run on GitHub (2026-12-29 18:27 UTC):** [the run](https://github.com/burkink/movie-list/actions/runs/52585728292) compared, published, deployed and cleaned up in 3.5 minutes. It added no films, because it reused the answers saved by that morning's build, which are kept for 3 days. So a run that adds films is still to come.
