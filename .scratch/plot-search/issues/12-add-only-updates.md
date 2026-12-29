# 12: Monthly updates only add new films

**What to build:** The monthly update adds the films the live Plot index doesn't have yet, instead of building everything again (Owner's request, 2026-12-29; spec §5.4).

**Blocked by:** 10: Monthly index updates

**Status:** in progress

- [x] The update starts from the live index. Its films keep their plots, themes and vectors.
- [x] Only articles of films that aren't in the index are read, and only their plots are embedded.
- [x] A full rebuild is still possible by hand.
- [ ] One run on GitHub has added films and deployed the result.

## Comments

**Built on 2026-12-29, not live yet.** Tried for real: the index of 2026-12-25 was extended with what Wikidata and Wikipedia had four days later.

| | From scratch (GitHub, 2026-12-29) | Adding films (M1, 2026-12-29) |
| --- | --- | --- |
| Finding films on Wikidata | 5 min | 7 min |
| Reading Wikipedia | 51 min for 25,878 articles | 8 min for 4,374 articles |
| Embedding | 76 min for 88,057 passages | 3 s for 80 passages |

- **Same result:** 24 films were added. The new index has every film of the live one, which was built from scratch the same day, plus one that has appeared since. Test searches: 23 of 28 in both.
- **Films without a usable plot are read again every time**, about 4,400 of them. Many get a plot later, above all new releases. This is most of the run time.
- **The number of Wikipedia languages is updated for films in the index too.** It decides the popularity boost and grows after a release, and Wikidata's answers hold it anyway. 196 films changed in four days.
- **Not picked up without a rebuild:** plots rewritten on Wikipedia, changed genres or years, and films that no longer fit the rules, including new entries on the always-out list. The same goes for changes to how plots, themes or passages are made. A changed embedding model or passage size stops the run with an error.
- The comparison with the live index stays. New films can push an expected film out of the first 30.
