# 05: Search page for everyone, with limits

**What to build:** Anyone can open `/search`, describe a film, set filters and get 15 **Plot matches**, each with its best-matching passage. The site-wide limits apply from the first day. There is no Gemini yet (spec §6, §7, §8).

**Blocked by:** 04: Publish the index and deploy the API with it

**Status:** in progress

**Owner decided (2026-12-29):** the page doesn't say which countries it leaves out (spec §12).

- [x] "Plot search" is in the top navigation and works on a phone. The page has the text field, the decade, genre and language controls, and "Hidden gems".
- [x] Results are a list with poster, title, year and passage, with placeholders while loading. Each opens the existing film page or modal. A film without a poster uses the placeholder card.
- [x] **Limits:** 1 Visitor search a minute and 350 a day, site-wide; the Owner has no minute limit and can use whatever is left of 400. The day resets at midnight Pacific time.
- [x] One SQL statement checks and counts a search. Tests cover two searches at once, the day change, and Visitors not reaching the Owner's 50.
- [x] The page shows a countdown when it's too soon and the reopening time when the day is used up. The server enforces both.
- [x] Films the site doesn't have are fetched from TMDB and stored before they are shown. One that TMDB no longer has is replaced by the next candidate.
- [x] Everyone sees the "Watched" badge. No response to a Visitor reveals the Watchlist or Dismissals.
- [x] Descriptions are checked for length, refused from other sites, and never stored, logged or put in the page address.
- [x] If the API fails or is slow, the page says so and keeps what was typed.
- [x] Wikipedia is credited, with a link to each film's article and the licence. The page says results may contain spoilers.
- [x] The Playwright smoke test runs one plot search against the stand-in API.
- [x] Site spec §4 says why Visitors may use this search but not ⌘K.

## Comments

**Built (2026-12-29)** on the branch `plot-search-05-search-page`. Not merged.

- **Before merging:** the live database needs the new table: `drizzle/0003_plot_search_usage.sql`. Without it every search fails, and the rest of the site works as before. The dev database has it.
- **Limits on real Postgres:** of 12 Visitor searches sent at once, exactly 1 passed, three times in a row. With 5 searches left in the day, exactly 5 of 12 Owner searches passed.
- **Tried against the live API**, on desktop and at phone size: the first search took about 10 seconds because the API was asleep. The page says so after 2.5 seconds.
- **When TMDB doesn't answer**, the page shows the films the site already has and says that some matches are missing.
- **Filters:** the genres, decades and languages are a fixed list in `web/src/lib/plot-search.ts`, because the API doesn't return them. Languages with fewer than 40 films in the index are left out. Check the list when an index changes a lot.
- **The daily TMDB refresh now takes 800 films a run instead of 200.** Searches can store up to 21,500 films, and TMDB's terms want each one refreshed within 6 months.
- **Navigation:** five links need smaller text on phones. At 320 px wide the row scrolls sideways.
