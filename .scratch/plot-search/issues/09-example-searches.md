# 09: Example searches that cost nothing

**What to build:** Four to six example searches on `/search` that anyone can click for instant results. They never count towards the limits (spec §7, §8).

**Blocked by:** 08: Gemini picks the 15 and explains them

**Status:** ready-for-agent

- [ ] The Owner approves the list of examples.
- [ ] The site prepares the results itself and stores them in Neon, because GitHub has no Gemini key. A daily Vercel schedule checks the live index version and prepares them again only when it has changed.
- [ ] Clicking an example makes no API or Gemini call and works when the day's searches are used up.
- [ ] Where Gemini isn't used, examples show passages instead of reasons.
- [ ] If preparing fails, the old examples stay. The day's limit is lowered by the Gemini calls this used, so the total stays within 400.
- [ ] Owner badges and actions work on example results, and dismissed films are hidden from the Owner.
