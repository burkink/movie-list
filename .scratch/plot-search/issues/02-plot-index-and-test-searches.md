# 02: Plot index and test searches

**What to build:** A **Plot index** built from the catalogue, and a command that runs the 16 test searches against it and prints a score. It shows whether the new search beats the draft app before anything is added to the site (spec §5.2, §6 step 3, §9).

**Blocked by:** 01: Build the film catalogue

**Status:** ready-for-agent

- [ ] Plots are split into overlapping passages that fit the embedding model. A test proves the last words of a long plot are indexed.
- [ ] The index holds int8 vectors and a SQLite FTS5 keyword index, plus a file with its version, build date, film count and settings.
- [ ] Searching merges the two rankings, applies the popularity boost (off for "Hidden gems") and the decade, genre and language filters, and returns 30 films, each with its best-matching passage.
- [ ] The search code is separate from the build code and small enough for the API image.
- [ ] The 16 test searches are a data file in the repo. The command reports the share of expected films among the 30 and lists the ones it missed.
- [ ] The draft app is measured on the same searches first, as the baseline.
- [ ] `bge-small-en-v1.5` and `bge-base-en-v1.5` are compared on score, index size and time per search. On a near tie, the small one wins.
- [ ] At least 80% of the expected films are among the 30. If not, stop and discuss it with the Owner before ticket 03.
- [ ] The Owner reads the full 30 for three of the broad searches. The scores, the chosen model and the settings are recorded in the comments.
