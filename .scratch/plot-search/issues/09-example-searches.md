# 09: Example searches that cost nothing

**What to build:** Four to six example searches on `/search` that anyone can click for instant results. They never count towards the limits (spec §7, §8).

**Blocked by:** 08: Gemini picks the 15 and explains them

**Status:** ready-for-agent

- [x] The Owner approves the list of examples.
- [x] The site prepares the results itself and stores them in Neon, because GitHub has no Gemini key. A daily Vercel schedule checks the live index version and prepares them again only when it has changed.
- [x] Clicking an example makes no API or Gemini call and works when the day's searches are used up.
- [x] Where Gemini isn't used, examples show passages instead of reasons.
- [x] If preparing fails, the old examples stay. The day's limit is lowered by the Gemini calls this used, so the total stays within 400.
- [x] Owner badges and actions work on example results, and dismissed films are hidden from the Owner.

## Comments

**Built on 2026-12-29, not live yet.** The examples the Owner approved. All but the fifth are from the test searches; the Owner asked for one about magic in place of "Dysfunctional family road trip":

1. Someone relives the same day
2. Heist with a twist ending
3. The narrator can't be trusted
4. Romance in New York in winter, a twist but a happy ending
5. A magic spell that goes wrong
6. Lonely person falls in love with an AI

The list is `PLOT_EXAMPLES` in `web/src/lib/plot-search.ts`. After a change to it, the next daily run prepares what is new.

- **Tried with the live API and the real Gemini:** the first run prepared five of the six in 72 seconds. Gemini timed out on one, and a second run prepared it in 5 seconds. The magic example, added later, needed four tries, because Gemini was overloaded.
- **All or nothing:** an example is stored only when Gemini has explained all of its films. Until then it keeps its old results, or isn't on the page.
- **Limits:** each Gemini call counts as one of the Owner's searches. That is up to 6 on a day when the index has changed.
- **The list of examples isn't cached.** A build soon after another one reused the first one's database answers, so the list from before the daily job came back.
- **To go live:** add the table `plot_examples` to the live database before merging. Then run the schedule `prepare-plot-examples` by hand once, or wait for its daily run at 05:47 UTC.
