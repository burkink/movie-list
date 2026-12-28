# 02: Plot index and test searches

**What to build:** A **Plot index** built from the catalogue, and a command that runs the 16 test searches against it and prints a score. It shows whether the new search beats the draft app before anything is added to the site (spec §5.2, §6 step 3, §9).

**Blocked by:** 01: Build the film catalogue

**Status:** resolved

- [x] Plots are split into overlapping passages that fit the embedding model. A test proves the last words of a long plot are indexed.
- [x] The index holds int8 vectors and a SQLite FTS5 keyword index, plus a file with its version, build date, film count and settings.
- [x] Searching merges the two rankings, applies the popularity boost (off for "Hidden gems") and the decade, genre and language filters, and returns 30 films, each with its best-matching passage.
- [x] The search code is separate from the build code and small enough for the API image.
- [x] The 16 test searches are a data file in the repo. The command reports the share of expected films among the 30 and lists the ones it missed.
- [x] The draft app is measured on the same searches first, as the baseline.
- [x] `bge-small-en-v1.5` and `bge-base-en-v1.5` are compared on score, index size and time per search. On a near tie, the small one wins.
- [x] At least 80% of the expected films are among the 30. If not, stop and discuss it with the Owner before ticket 03.
- [x] The Owner reads the full 30 for three of the broad searches. The scores, the chosen model and the settings are recorded in the comments.

## Comments

**Built (2026-12-25)** on the branch `plot-search-02-index`:

```bash
uv run --all-packages --all-extras python -m plot_search.build.index
```

```bash
uv run --all-packages --all-extras python -m plot_search.build.evaluate --show "Heist with a twist ending"
```

**Score: 23 of the 28 expected films are among the 30 (82%), so the 80% bar is met, with no film to spare.**

| Expected films among the 30 | Draft app | Plots only | Plots and themes |
| --- | --- | --- | --- |
| Test searches (28 films) | 1 (4%) | 13 (46%) | **23 (82%)** |
| Specific tuning searches (40) | 11 (28%) | 35 (88%) | 36 (90%) |
| Mood and theme tuning searches (51) | not measured | 14 (27%) | 30 (59%) |

- **How independent the score is:** no setting was chosen on the test searches. But the first test run (46%) showed which films were missed, and that led to adding themes. So 82% is probably a little flattering. Add new test searches when real ones disappoint.
- **Still missed:** *Inside Man* (place 73), *Palm Springs* (84), *Moon* (45), *Fargo* (141) and *The Hateful Eight* (below 1,000).
- **Weakest:** searches about mood alone, such as "feel-good film about following your dreams".
- **The draft** was measured on its own 40 nearest plots, before its TMDB and Gemini steps. 8 of the 28 films aren't in its data. Its model reads the first 256 tokens of a plot, which settles the open question in spec §2.

**Model: `bge-small-en-v1.5`.** Compared on a random third of the films, both with themes:

| | Small | Base |
| --- | --- | --- |
| Test films among the 30 | 25 of 28 | 23 of 28 |
| Tuning films among the 30 | 57 of 62 | 57 of 62 |
| Model file | 34 MB | 110 MB |
| Passage vectors, whole catalogue | 34 MB | 68 MB (calculated) |
| Embedding one search, 1 thread | 5 ms | 11 ms |

This comparison ran unquantized on a GPU to save time. The score above is from the real index. The quantized model has unsigned weights, because signed ones can give different results on different processors.

**Settings:** passages of 220 tokens with an overlap of 50; themes 1.0, keywords 0.5, popularity 4.0. Nearby values do about equally well. Other passage lengths weren't tried.

**Size and speed:** 87,984 passages and 4,542 themes. The index is 151 MB, or 99 MB compressed together with the model, which ticket 04 needs for the registry limit. On an M1 with 1 thread it loads in 0.5 s, uses about 210 MB of memory at its peak and takes 36 ms a search. Embedding everything takes about 30 minutes on all cores of an M1 (three quarters of it took 23). Vectors are kept, so a rebuild with few changes takes seconds. **Ticket 10 must keep them between runs too.**

**The full 30 for three broad searches.** The Owner read them on 2026-12-25 and found all three good.

**Romance in New York in winter, a twist but a happy ending:** Serendipity (2001), Holiday Inn (1942), Carol (2015), Sleepless in Seattle (1993), Unfaithful (2002), The Age of Innocence (1993), Rebecca (1940), Winter's Tale (2014), Crimson Peak (2015), Little Women (2019), White Christmas (1954), Coming to America (1988), An Affair to Remember (1957), Breakfast at Tiffany's (1961), Enchanted (2007), Brooklyn (2015), Brokeback Mountain (2005), Snow White and the Seven Dwarfs (1937), The Curious Case of Benjamin Button (2008), What Happens in Vegas (2008), The Apartment (1960), It Happened One Night (1934), When Harry Met Sally... (1989), Maid in Manhattan (2002), Love Actually (2003), West Side Story (2021), Atonement (2007), Past Lives (2023), Dirty Dancing (1987), Love Story (1970).

**Heist with a twist ending:** Femme Fatale (2002), The Sting (1973), Ocean's Eleven (2001), The Killing (1956), Entrapment (1999), Heat (1995), Den of Thieves (2018), Ocean's 8 (2018), Lock, Stock and Two Smoking Barrels (1998), Ocean's Thirteen (2007), Masterminds (2016), The Italian Job (2003), How to Rob a Bank (2026), Jingle Bell Heist (2025), Overdrive (2016), Heist (2015), Quick Change (1990), Stolen (2012), Now You See Me (2013), Lassiter (1984), American Hustle (2013), Tower Heist (2011), Mission: Impossible (1996), Reservoir Dogs (1992), Crime 101 (2026), The Fast and the Furious (2001), A Fish Called Wanda (1988), The Real McCoy (1993), Fast & Furious 6 (2013), Heist (2001).

**Epic adventure with a sad ending:** Apocalypto (2006), The Lord of the Rings: The Return of the King (2003), The Lord of the Rings: The Fellowship of the Ring (2001), Pirates of the Caribbean: At World's End (2007), The Lion King (1994), The Odyssey (2026), 10,000 BC (2008), The Lord of the Rings: The Two Towers (2002), Titanic (1997), The Hobbit: An Unexpected Journey (2012), Gladiator (2000), The Hobbit: The Desolation of Smaug (2013), Nausicaä of the Valley of the Wind (1984), The Prince of Egypt (1998), Immortals (2011), The Good, the Bad and the Ugly (1966), Troy (2004), The Lord of the Rings (1978), Conan the Barbarian (1982), Braveheart (1995), Exodus: Gods and Kings (2014), Avatar (2009), The Last Samurai (2003), Gallipoli (1981), The Golden Compass (2007), 1492: Conquest of Paradise (1992), Mufasa: The Lion King (2024), Australia (2008), Sodom and Gomorrah (1962), Genghis Khan (1965).
