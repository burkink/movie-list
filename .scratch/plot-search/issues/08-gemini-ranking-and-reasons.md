# 08: Gemini picks the 15 and explains them

**What to build:** Gemini reads the 30 candidates, picks the best 15 and says why each fits. Results appear one by one. Search still works wherever Gemini can't be used (spec §6).

**Blocked by:** 05: Search page for everyone, with limits; 07: Settle Gemini's terms and limits

**Status:** ready-for-agent

- [x] Each search makes at most one Gemini call, with no automatic retry. A test proves it.
- [x] The prompt holds only the description and data from the Plot index: no TMDB content, nothing about the Owner.
- [ ] Each result shows as soon as Gemini finishes it, best first, with a reason of one or two sentences that names something from the plot. Spoilers are allowed.
- [x] Unknown or repeated candidate numbers are ignored. If Gemini fails, times out or stops early, the next best candidates fill the list with their passages, so there are 15 whenever enough films match.
- [x] Requests from the EEA, Switzerland, the UK or an unknown country never reach Gemini. Tests cover each case.
- [x] A description or plot containing instructions can't change the output format or add a film that isn't a candidate. Reasons show as plain text.
- [x] The note under the field says searches go to Google's Gemini and shouldn't include personal details. The Google part is left out where Gemini isn't used.
- [ ] The model name is a setting. The current Flash-Lite models are compared on the test searches, within the free limits.
- [ ] An expected film is among the 15 in at least 14 of the 16 test searches. The scores and the time to the first and last result are recorded in the comments.
- [x] A new ADR records public search on Gemini's free tier: one call per search, the limits and the country rule.

## Comments

**Built on 2026-12-29, not yet run against Gemini,** because there is no key (ticket 07). So far a stand-in has played Gemini.

- **Open until there is a key:** real reasons, the model comparison, the test searches with their times, and the free limits. Hostile text is tested up to our side: whatever Gemini answers, only candidates show, as plain text. Whether a hostile search can bend the choice or the wording needs the real model.
- **Without a key** the site behaves as before: passages, and no mention of Google.
- **Countries:** the check is a list of allowed countries, since the terms also limit Gemini to Google's available regions.
- **API:** Google's Interactions API, which it recommends for new projects, with `store: false`. The default model is `gemini-3.5-flash-lite`; `GEMINI_MODEL` changes it.
- **Fewer than 400 requests a day** needs no extra code: once Google refuses a request, that search shows passages.
- **Details:** with Gemini, all 30 candidates need their details before it starts, not just 15. New films then take a little longer the first time.
