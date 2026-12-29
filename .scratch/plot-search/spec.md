# Spec: Plot search

Status: approved by the Owner on 2026-12-25. Tickets are in [`issues/`](issues/). Tickets 01 to 03 are done. Ticket 04 is live in the API, with two checks left. Ticket 05, the page, is live since 2026-12-29. So are tickets 06, 08 and 09: the Owner's buttons, Gemini and the example searches. Terms in **bold** are defined in [`GLOSSARY.md`](../../GLOSSARY.md) or in §3.

## 1. Goals and non-goals

**Goals**

- Anyone can describe a film in plain English ("a romance in New York in winter, a twist but a happy ending") and get 15 **Films** that fit, each with a reason.
- Results are films people have heard of. The draft app ([rag-movie-search](https://github.com/burkink/rag-movie-search)) mostly returned obscure ones.
- The **Owner** can save, snooze or dismiss a result with the same actions as a **Recommendation**.
- New films appear without manual work.
- It runs on free tiers, like the rest of the site.
- The draft app is retired once this is live.

**Non-goals for v1**

- Tuning for "what was that film called?". A specific description should still work, but discovery comes first.
- Using the **Taste profile** in the ranking.
- Search history, for the Owner or Visitors.
- Follow-ups such as "more like this, but funnier".
- Plots or searches in languages other than English.

## 2. What was wrong with the draft

Measured on its data on 2026-12-25:

| Problem | Evidence | Fix |
| --- | --- | --- |
| Most of each plot is never read | The median plot is 328 words. The embedding model cuts text at 128 or 256 tokens (not confirmed which), so about 22–39% of all plot text is seen, usually the start. Endings and twists are lost. | Index each plot in passages (§5.2) |
| Popularity is applied too late | It only re-sorts the 40 nearest plots | A cutoff on the catalogue and a boost before the shortlist (§5.1, §6) |
| Well-known films are missing | Removing duplicate titles dropped 2,176 rows, including *Heat* (1995), *Titanic* (1997) and *King Kong* (2005) | Identify films by TMDB ID, never by title |
| It is out of date | The dataset ends in 2017 | Build from Wikipedia, monthly (§5.4) |

## 3. New terms

To add to `GLOSSARY.md` when building starts:

- **Plot search**: finding **Films** by describing their plot. Open to everyone. _Avoid_: RAG, semantic search. ⌘K stays "search": it finds titles and is for the Owner only.
- **Plot match**: a **Film** returned by a **Plot search**. Unlike a **Recommendation**, it may be a **Watched film**. _Avoid_: Recommendation, hit.
- **Plot index**: the films, plots, themes and vectors a **Plot search** runs against. Each monthly build makes a new version.

## 4. Decisions

| Area | Decision |
| --- | --- |
| Who | Everyone |
| Limits | Site-wide: 1 Visitor search per minute, 400 searches a day in total, 50 of them reserved for the Owner. The Owner skips the minute limit. |
| Results | 15, chosen by Gemini from 30 candidates in one call |
| Popularity | A cutoff (Wikipedia articles in 10+ languages) and a boost. "Hidden gems" removes the boost, not the cutoff. |
| Countries | No films from India, China, Africa or South America. English-language co-productions stay (§5.1). |
| Already handled films | Watched and Watchlist films stay, with a badge. Not interested and active Snoozes are hidden from the Owner. |
| Spoilers | Allowed, with a "may contain spoilers" note |
| EEA, UK, Switzerland, and where Google doesn't offer Gemini | Search without Gemini |
| Storage | Nobody's searches or results are stored |
| Hosting | The existing Cloud Run API. No new service. |
| Budget | Free tier. Moving to paid Gemini means turning on billing and adding the EEA, the UK and Switzerland to the list of countries. |

## 5. The Plot index

### 5.1 Which films

A film is in the index when all of these hold:

- Wikidata gives it a TMDB ID and an IMDb ID.
- It has an English Wikipedia article with a plot of at least 100 words.
- It has Wikipedia articles in at least 10 languages, or it is a **Watched film**.
- It is not from an excluded country. This applies to Watched films too.

Title, year, genres, countries and original languages come from Wikidata, categories from the Wikipedia article. **No TMDB content goes into the index, the ranking or the Gemini prompt**, which keeps the site inside the rules in the [site spec §15](../site-revamp/spec.md); only TMDB IDs are used, to show the right film.

**Excluded countries** (Owner's choice, 2026-12-25): India, China, every African country (Egypt included) and every South American country. They are listed by country code in the build's settings, not looked up by continent: Wikidata also places France in both continents because of its overseas regions. British India counts as India. Hong Kong, Taiwan, Mexico, Central America and the Caribbean are not excluded.

A film is left out when:

- all its countries of origin are excluded, or
- some are, and English is not one of its original languages.

| Films above the 10-language cutoff | Count | Examples |
| --- | --- | --- |
| Out: only excluded countries | 1,490 | *3 Idiots*, *RRR*, *Farewell My Concubine* |
| Out: co-productions without English | 327 | *City of God*, *Wild Tales*, *Crouching Tiger, Hidden Dragon* |
| Kept: co-productions with English | 263 | *Mission: Impossible – Fallout*, *Encanto*, *Dune: Part Two*, *District 9* |

Leaving out every film with any link to these countries would have removed that last group. The rule has some misses both ways: it drops *Z* (France and Algeria, in French) and films whose language is missing on Wikidata, such as *The Hills Have Eyes* (2006), and it keeps *My Name Is Khan* (India and the US, in Hindi and English). A short list in the build's settings can force single films in or out.

The first build (2026-12-25) has 21,504 films. [Ticket 01](issues/01-build-the-film-catalogue.md) lists what each rule removed. It takes about an hour, because Wikipedia limits how fast it can be read.

The build reads Watched films from the site's public `/api/watched`. It does not include Watchlist films below the cutoff, because the Watchlist is private and the index is public (§5.3).

### 5.2 How plots are indexed

- Each plot is split into overlapping passages that fit the embedding model, each starting with the title and year.
- Each film also gets **themes**, taken from its Wikipedia categories: "about time loops", "set around New Year", "with unreliable narrators". A plot says what happens, but rarely what kind of film it is, and without themes only 46% of the expected test films were found. Categories about studios, awards, years and crew are dropped.
- Each passage and each theme gets a vector (int8). Plots and themes also go into a keyword index (SQLite FTS5).
- The embedding model is a small open one that runs on CPU. The candidates are `bge-small-en-v1.5` (34 MB) and `bge-base-en-v1.5` (110 MB), both quantized. The test searches (§9) decide; on a near tie, the small one wins. **Chosen: the small one** ([ticket 02](issues/02-plot-index-and-test-searches.md)).

### 5.3 Where it lives

- GitHub Actions builds the index and publishes it as a versioned GitHub Release. Wikipedia text may be redistributed under CC BY-SA with attribution, so this can be public, unlike the MovieLens model.
- The API image copies the index and the embedding model in at build time, as it does with the ALS model ([ADR 0006](../../docs/adr/0006-plot-index-as-a-public-release.md)). A deploy keeps the live index unless it is told otherwise.
- Artifact Registry's free limit is 0.5 GB. Each new API version adds about 185 MB, even with the same index. The clean-up rule keeps two versions, about 440 MB with the model image. It can go over for a short time after a deploy, which costs well under a cent. If two versions no longer fit, keep one.

### 5.4 Updates

- A Vercel Schedule starts the GitHub workflow on the 1st of each month. GitHub's own schedules stop after 60 quiet days in a public repo.
- This needs a GitHub token on Vercel that can only start workflows in this repo. Such tokens expire, and then no build starts.
- The workflow adds the films that the live index doesn't have yet (Owner's choice, 2026-12-29), runs the test searches, then publishes and deploys. It reads Wikidata and Wikipedia slowly, because Wikipedia refuses fast readers with "429 Too Many Requests".
- Films in the index keep their plots, themes and vectors. Only their number of Wikipedia languages is updated, because it decides the popularity boost and grows quickly after a release.
- The index lists the films left out for lack of a plot. A later update reads their articles again only if the film is at most 3 years old or has no year: an article often gets its plot once the film is out.
- **Accepted:** later changes to a plot on Wikipedia, plots added for older films, and films that no longer fit the rules, are only picked up by a full rebuild, started by hand.
- If the film count drops by more than 5%, or the test searches find fewer films than in the live index, it stops and the live version stays. The Owner can turn this comparison off for one run by hand.
- Only the latest three releases are kept.
- The note shows when the live index is over 6 weeks old, whatever the reason.

## 6. How a search works

```mermaid
sequenceDiagram
  actor P as Visitor or Owner
  participant W as Next.js
  participant D as Neon
  participant A as Cloud Run API
  participant T as TMDB
  participant G as Gemini
  P->>W: description + filters
  W->>D: check and count against the limits
  W->>A: POST /v1/plot-search
  A-->>W: 30 candidates with plots
  W->>T: details for films the site doesn't have
  W->>D: store those films
  W->>G: description + 30 plots (one call, streamed)
  G-->>W: 15 picks with reasons, best first
  W-->>P: each result as it arrives
```

1. **Validate.** The description is 3–300 characters. Requests from other sites are refused, as in `/api/refresh`.
2. **Check the limits** (§7).
3. **Find candidates** (API). Apply the filters. A film's score adds up how well its best passage, its three best themes and its keywords fit, plus a popularity boost based on the number of Wikipedia languages, unless "Hidden gems" is on. Adding scores beat merging ranked lists on the tuning searches. Return the top 30.
4. **Get film details** (site). Films the site doesn't have are fetched from TMDB and stored in `films`, because film pages, Save and Dismissals all need that row. A film TMDB no longer has is dropped.
5. **Rank and explain** (Gemini). One streamed call picks the 15 best and gives one or two sentences on why each fits. Gemini returns candidate numbers, not titles; the site ignores unknown or repeated ones.
6. **Fill the gaps.** If Gemini fails, is slow or stops early, the remaining places go to the next best candidates, each with its best-matching plot passage instead of a reason.

For the Owner, Not interested and actively snoozed films are left out in step 3, so there are still 15 results. Everyone else gets the same list without that filter.

**One Gemini call per search is a rule.** Two would mean up to 800 calls a day, above the roughly 500 a day third parties report for the free tier. So Gemini doesn't interpret the description first; decade, genre and language are controls on the page.

**The description and plots are untrusted text.** Gemini gets no tools, its output must match a fixed schema, and the site shows it as plain text.

### Without Gemini

Google's terms allow "only Paid Services" for apps offered to users in the EEA, Switzerland or the UK. They also limit Gemini to Google's [available regions](https://aistudio.google.com/docs/available-regions), which leave out Russia, China, Hong Kong and Iran, among others. So the site keeps a list of allowed countries and compares it with Vercel's `x-vercel-ip-country` header. Everyone else, and anyone whose country is unknown, skips step 5: results are in candidate order with a plot passage. These searches count towards the limits too.

## 7. Limits

| | Visitors | Owner |
| --- | --- | --- |
| Per minute | 1 for all Visitors together | No limit |
| Per day | 350 for all Visitors together | Whatever is left of 400 |

- The day resets at midnight Pacific time, when Google resets its daily quota.
- One row in Neon holds the day, the two counts and the time of the last Visitor search. One SQL statement checks and updates it, so two searches at once can't both pass. Nothing about the person or the search is stored.
- A search counts once it passes the check, even if it fails later. Repeating a search counts again.
- When it's too soon, the page shows a countdown. When the day is used up, it says when search reopens.
- The example searches are prepared once per index version and don't count when clicked. The site prepares them, not the GitHub build, which has no Gemini key. Each one prepared counts as one of the Owner's searches, so the day stays within 400. Their results are the only ones stored.
- **Accepted:** one Visitor can use up all 350.

## 8. The page: `/search`

- "Plot search" in the top navigation. The film pages, cards and theme are the existing ones.
- A large text field, optional controls (decade, genre, language and "Hidden gems"), and four to six clickable examples below the Search button.
- 15 results as a list: poster, title, year and reason. Placeholders show until each arrives. A film without a poster uses the existing placeholder card.
- Everyone sees the "Watched" badge, which is already public.
- The Owner also sees a "Saved" badge, a "Hide watched" switch, and Save / Watched / Not now / Not interested with Undo.
- A line under the field: the search is sent to Google's Gemini, which may use it to improve its products, so leave out personal details; results may contain spoilers. It drops the Google part where Gemini isn't used.
- Wikipedia is credited on the page, with a link to each film's article and the CC BY-SA licence.

## 9. How we know it's better

The Owner accepted these searches on 2026-12-25. They live in the repo and can grow.

| # | Search | Expected films |
| --- | --- | --- |
| 1 | Romance in New York in winter, a twist but a happy ending | *Serendipity*, *The Apartment* |
| 2 | Heist with a twist ending | *Inside Man*, *The Sting*, *Ocean's Eleven* |
| 3 | Epic adventure with a sad ending | *Gladiator*, *Braveheart* |
| 4 | Someone relives the same day | *Groundhog Day*, *Edge of Tomorrow*, *Palm Springs* |
| 5 | The narrator can't be trusted | *Fight Club*, *The Usual Suspects*, *Shutter Island* |
| 6 | Strangers trapped together, one is a killer | *Identity*, *The Hateful Eight* |
| 7 | Lonely person falls in love with an AI | *Her* |
| 8 | Alone in space, slowly losing his mind | *Moon*, *Solaris* |
| 9 | Poor family cons its way into a rich household | *Parasite* |
| 10 | Couple erase each other from memory | *Eternal Sunshine of the Spotless Mind* |
| 11 | Murder investigation in a snowy small town | *Fargo*, *Wind River* |
| 12 | Young musician and an abusive teacher | *Whiplash* |
| 13 | Dysfunctional family road trip | *Little Miss Sunshine* |
| 14 | Revenge after years of imprisonment | *Oldboy*, *The Count of Monte Cristo* |
| 15 | Two strangers talk all night in a European city | *Before Sunrise* |
| 16 | A stripper marries a Russian oligarch's son | *Anora* |

- **Candidates:** the share of expected films among the 30. Proposed bar: 80%.
- **Results:** the number of searches with an expected film in the 15. Proposed bar: 14 of 16.
- The draft app is measured first, as the baseline.
- Broad searches have many good answers, so the Owner also reads the full results of a few before launch.
- 16 searches are few, so settings are never chosen on them. A separate set of tuning searches in the same file is for that: 30 specific ones and 20 about mood and theme.

## 10. Build order

| Step | What | Done when | Tickets |
| --- | --- | --- | --- |
| 1 | Build the catalogue and index locally. Measure the draft and both embedding models. | The candidate bar is met | 01, 02 |
| 2 | Add `POST /v1/plot-search` to the API and the index to its image | It is deployed, and the image size, memory, cold start and speed are recorded | 03, 04 |
| 3 | `/search` page, limits, film storage and Owner actions, without Gemini | Anyone can search, and the limits hold when searches arrive together | 05, 06 |
| 4 | Gemini ranking and reasons, the EEA rule and the fallback | The results bar is met | 07, 08, 09 |
| 5 | Monthly updates | One scheduled run has published a new index | 10 |
| 6 | Shut down kburkin-movie-search.app, turn off its domain renewal, archive its repo with a link here | The site is the only one | 11 |

Ticket 07 is for the Owner and can be done at any time before 08.

## 11. Changes to earlier decisions

- **[ADR 0003](../../docs/adr/0003-stateless-recommendations-api.md)** says the API does one thing. It gets a second endpoint, but stays stateless and holds no Gemini key: the site makes that call.
- **Site spec §15, rule 2** says the API receives only IMDb IDs and Liked verdicts. It will also receive search descriptions, filters and the TMDB IDs to leave out. It still receives no TMDB content.
- **Site spec §4** keeps search from Visitors because every keystroke would spend the TMDB key. Plot search is open, but fetches at most 30 films per search and is capped at 400 a day.
- Two new ADRs come with the build: the Plot index in the API image, and public search on Gemini's free tier.

New secrets: `GEMINI_API_KEY` and the workflow token, both on Vercel only.

## 12. Risks and open items

| Risk | Plan |
| --- | --- |
| Gemini's free limits aren't published | The Owner read them on 2026-12-29: 500 requests a day for 3.1 Flash-Lite, enough for 400 searches. If Google lowers them, searches beyond them run without Gemini. |
| Google shuts down Gemini 3.1 Flash-Lite on 2027-05-07 | Compare the models again before then (ticket 08) and set `GEMINI_MODEL` or change the default. |
| Google may use free-tier searches to improve its products | The note on the page. The paid tier doesn't have this, at an estimated half a cent per search. |
| Google doesn't allow apps "likely to be accessed" by under-18s | Accepted: the Owner decided on 2026-12-29 that Visitors get Gemini too, not only the Owner. The site is aimed at adults but has no age check. The paid tier has the same rule. |
| Visitors in the EEA, the UK and Switzerland | They search without Gemini (§6). Google's terms allow it for them only on the paid tier, and the Owner decided on 2026-12-29 to stay on the free one. The costs are in ticket 07. |
| Cloud Run costs | Measured in step 2: a search takes about 0.25 s, so 400 a day use about 2% of the free compute. Starting an instance costs more, up to 35 CPU-seconds with the start-up boost. With a start every 15 minutes all month, the total is about 57%. The recommendations share the same free compute. The $1 budget alert stays. |
| Public searches keep Neon awake | Only the limit check and film storage use it. Watch the monthly compute hours after launch. |
| The API wakes slowly | Measured in step 2: a new instance starts in about 7 s. The page shows progress meanwhile. |
| Visitors who search for, say, Bollywood films get weak results and don't know why | Accepted: the Owner decided on 2026-12-29 that `/search` doesn't say which countries it leaves out |
| Wikipedia languages favour older and European films | "Hidden gems" and the filters help. Revisit the cutoff if good films are missing. |
