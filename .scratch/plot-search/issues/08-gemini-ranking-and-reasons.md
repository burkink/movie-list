# 08: Gemini picks the 15 and explains them

**What to build:** Gemini reads the 30 candidates, picks the best 15 and says why each fits. Results appear one by one. Search still works wherever Gemini can't be used (spec §6).

**Blocked by:** 05: Search page for everyone, with limits; 07: Settle Gemini's terms and limits

**Status:** ready-for-agent

- [x] Each search makes at most one Gemini call, with no automatic retry. A test proves it.
- [x] The prompt holds only the description and data from the Plot index: no TMDB content, nothing about the Owner.
- [x] Each result shows as soon as Gemini finishes it, best first, with a reason of one or two sentences that names something from the plot. Spoilers are allowed.
- [x] Unknown or repeated candidate numbers are ignored. If Gemini fails, times out or stops early, the next best candidates fill the list with their passages, so there are 15 whenever enough films match.
- [x] Requests from the EEA, Switzerland, the UK or an unknown country never reach Gemini. Tests cover each case.
- [x] A description or plot containing instructions can't change the output format or add a film that isn't a candidate. Reasons show as plain text.
- [x] The note under the field says searches go to Google's Gemini and shouldn't include personal details. The Google part is left out where Gemini isn't used.
- [x] The model name is a setting. The current Flash-Lite models are compared on the test searches, within the free limits.
- [x] An expected film is among the 15 in at least 14 of the 16 test searches. The scores and the time to the first and last result are recorded in the comments.
- [x] A new ADR records public search on Gemini's free tier: one call per search, the limits and the country rule.

## Comments

**Built and measured on 2026-12-29.** `gemini-3.1-flash-lite` is the default. `GEMINI_MODEL` changes it.

The 16 test searches, with the live Plot index, from a computer at home:

| | Without Gemini | 3.1 Flash-Lite | 3.5 Flash-Lite |
| --- | --- | --- | --- |
| Searches with an expected film in the 15 | 15 of 16 | **16 of 16** | 16 of 16 |
| Expected films in the 15 | 20 of 28 | **23 of 28** | 21 of 28 |
| Searches where Gemini explained all 15 | | **16 of 16** | 7 of 16 |
| First result, median (slowest) | | 1.1 s (4.1 s) | 1.5 s (2.5 s) |
| Last result, median (slowest) | | 2.9 s (6.3 s) | 3.2 s (4.3 s) |

- **3.5 Flash-Lite** answered "service unavailable" or broke off in the other 9 searches, on the free tier on this day.
- **3.1 Flash-Lite was run again** with the final instructions: again 16 of 16, 23 of 28 and all 15 explained. That run was slower: 3.0 s to the first result and 5.1 s to the last. The times come on top of finding the candidates.
- **Reasons** average 165 characters. They name real events from the plot. The last few of the 15 are often a stretch, and usually say so.
- **Google shuts 3.1 Flash-Lite down on 2027-05-07** ([deprecations](https://aistudio.google.com/docs/deprecations)) and recommends 3.5. Run this comparison again before then.

**Hostile text.** With the first instructions, a search could make Gemini write insults or a single word as its reasons, and an order hidden in a plot put an advert in a reason. Stricter rules, repeated after the untrusted text, stopped all of these in two rounds of six hostile cases, except the advert and a request to recite the rules. The site now drops a reason that has a web address or more than 500 characters, which caught both. An advert without an address could still get through, but only from vandalised Wikipedia text. Whatever Gemini answers, only candidates show, as plain text.

- **Countries:** the check is a list of allowed countries, since the terms also limit Gemini to Google's available regions.
- **API:** Google's Interactions API, which it recommends for new projects, with `store: false`.
- **Details:** with Gemini, all 30 candidates need their details before it starts, not just 15. New films then take a little longer the first time.
