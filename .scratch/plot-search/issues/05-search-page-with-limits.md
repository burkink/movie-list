# 05: Search page for everyone, with limits

**What to build:** Anyone can open `/search`, describe a film, set filters and get 15 **Plot matches**, each with its best-matching passage. The site-wide limits apply from the first day. There is no Gemini yet (spec §6, §7, §8).

**Blocked by:** 04: Publish the index and deploy the API with it

**Status:** ready-for-agent

**Owner decides:** should the page say which countries it leaves out (spec §12)? Recommended: yes, in one short line.

- [ ] "Plot search" is in the top navigation and works on a phone. The page has the text field, the decade, genre and language controls, and "Hidden gems".
- [ ] Results are a list with poster, title, year and passage, with placeholders while loading. Each opens the existing film page or modal. A film without a poster uses the placeholder card.
- [ ] **Limits:** 1 Visitor search a minute and 350 a day, site-wide; the Owner has no minute limit and can use whatever is left of 400. The day resets at midnight Pacific time.
- [ ] One SQL statement checks and counts a search. Tests cover two searches at once, the day change, and Visitors not reaching the Owner's 50.
- [ ] The page shows a countdown when it's too soon and the reopening time when the day is used up. The server enforces both.
- [ ] Films the site doesn't have are fetched from TMDB and stored before they are shown. One that TMDB no longer has is replaced by the next candidate.
- [ ] Everyone sees the "Watched" badge. No response to a Visitor reveals the Watchlist or Dismissals.
- [ ] Descriptions are checked for length, refused from other sites, and never stored, logged or put in the page address.
- [ ] If the API fails or is slow, the page says so and keeps what was typed.
- [ ] Wikipedia is credited, with a link to each film's article and the licence. The page says results may contain spoilers.
- [ ] The Playwright smoke test runs one plot search against the stand-in API.
- [ ] Site spec §4 says why Visitors may use this search but not ⌘K.
