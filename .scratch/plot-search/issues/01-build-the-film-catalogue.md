# 01: Build the film catalogue

**What to build:** A command that builds the list of films **Plot search** can find, with their plots, from Wikidata and English Wikipedia. It runs on a laptop and later in GitHub Actions. Running it again picks up new films (spec §5.1).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] A new uv workspace member holds the build code, with its dependencies kept out of the API image.
- [x] Each film has its TMDB ID, IMDb ID, title, earliest release year, genres, countries, original languages, number of Wikipedia languages, plot, and article link and revision. Films are identified by TMDB ID, never by title. No field comes from TMDB.
- [x] A film gets in only with a plot of 100+ words and articles in 10+ languages. **Watched films**, read from the public `/api/watched`, skip the 10-language rule.
- [x] The country rule is applied to every film, Watched ones included, from a list of country codes in the settings. A short list can force single films in or out. Tests cover: only excluded countries, a co-production with English, one without, a missing country, a missing language and British India.
- [x] Requests are paced and retried after "429 Too Many Requests", with a client name that holds no personal details. A stopped run can continue where it left off.
- [x] The run reports how many films each rule removed. The final count, size and run time are recorded in this ticket's comments.
- [x] All 29 films checked for the test searches (spec §9), plus *Heat* (1995), *Titanic* (1997) and *King Kong* (2005), are in the catalogue.
- [x] **Plot search**, **Plot match** and **Plot index** are added to `GLOSSARY.md` (spec §3).

## Comments

**Built (2026-12-25)** on the branch `plot-search-01-catalogue`: the workspace member `search/` (package `plot_search`). Its dependencies are in a `build` extra, so the API doesn't install them. Run it with:

```bash
uv run --all-packages --all-extras python -m plot_search.build.catalogue
```

It writes `catalogue.jsonl` and `catalogue.json` to `data/plot-search/`, which git ignores.

**The first catalogue: 21,504 films**, 72 MB, median plot 544 words.

| Of 28,858 films found on Wikidata | Films |
| --- | --- |
| Fewer than 10 Wikipedia languages (only Wikidata's wider count reached 10) | 1,227 |
| Only excluded countries | 1,466 |
| Excluded country, not in English | 318 |
| Same TMDB ID as another film | 2 |
| No plot section | 1,938 |
| Plot under 100 words | 2,403 |

- **Checked:** the 29 films of the test searches, *Heat* (1995), *Titanic* (1997) and *King Kong* (2005) are all in. No film breaks the country rule, and every TMDB and IMDb ID is unique.
- **Watched films:** 685 of 704 are in. *RRR* and *Aguirre, the Wrath of God* are out by the country rule, 12 have no plot or a short one, and 5 weren't found on Wikidata with an English article (TMDB 65301, 94562, 637293, 1288507, 1551507).
- **"No plot section" is mostly right.** In a sample of 100, most were wrestling shows, concerts, redirects, or articles with no plot. "Overview" and similar headings are not read.
- **Run time: 57 minutes** from nothing, 51 of them reading plots. A short rerun, which logs its waits, was told to wait 38 seconds three times in 40 requests ("429 Too Many Requests"), so Wikipedia's limit is the likely cause. Answers are kept for 3 days: a rerun takes seconds, and a stopped run goes on where it left off.
- **Wikidata's film count includes sister sites** such as Wikiquote. The build counts Wikipedia languages only.
- **Country names:** the Netherlands and some former countries have no ISO code on Wikidata, so those films carry the country's name. The rule isn't affected: none of them belongs to an excluded country.
- **`api/Dockerfile`** now copies `search/pyproject.toml`. Without it the API image no longer builds, because the lock file lists every workspace member. Checked by running its install step both ways; the full image wasn't built.

103 Python tests pass, 57 of them new.

**Changed in ticket 02 (2026-12-25):** each film also has its Wikipedia categories, and its type from Wikidata counts as a genre. Without the type, only 295 films were marked as animation; now 1,495 are. The cache keeps whole articles, so a change to what is read from them no longer needs another hour. The catalogue has 21,505 films, and 686 of 705 Watched films.
