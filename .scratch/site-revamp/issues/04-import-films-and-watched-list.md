# 04: Import the 700 films and show them in 02 Watched

**What to build:** All of the Owner's existing Watched films appear in section 02 of the public page, newest first, as a poster grid with infinite scroll. Films without a poster show the poster placeholder card. A one-off migration loads them from the legacy parquet file into Neon with full TMDB details, and reports any rows it couldn't match. The TMDB attribution appears from this point on (spec §4, §13, §15).

**Blocked by:** 01: Switch Python tooling to uv and ruff; 02: Walking skeleton on Vercel

**Status:** resolved

- [x] The migration script (Python, in the `ml` workspace member) reads the legacy parquet and resolves each IMDb ID to a TMDB Film through TMDB's find endpoint. It fetches details with credits and videos, and upserts Films and Watched films for `OWNER_GITHUB_ID`.
- [x] It carries over Liked, comment and watch date (null where unknown). It synthesises creation times from the legacy index so undated films keep today's order. It drops `imdb_rating` and `box_office`, and fills `vote_average`, `revenue` and `runtime` from TMDB.
- [x] It is idempotent (re-running changes nothing) and caches TMDB responses on disk. It prints a manual-fix list that includes the 4 "Not found" rows, and it can read a small CSV of fixes on a second run.
- [x] The Watched section renders the first 48 films on the server, then loads further pages of 48 with a cursor as the Visitor scrolls. Order: watch date (newest first, undated last), then creation time.
- [x] Each card shows the poster (TMDB CDN, unoptimised) or the placeholder card (same 2:3 shape, title in the display serif, year, muted background), plus the title, year and a 👍 marker for Liked films.
- [x] Comments are never included in what a Visitor's query returns.
- [x] The footer and About show the approved TMDB logo and the required notice.
- [x] Count check: the Neon dev branch holds 700 Watched films minus the reported unmatched rows.

## Comments

- 2026-12-17: Import run against the Neon dev branch. 695 watched films = 700 legacy rows - 4 unmatched - 1 skipped. Rerunning changes 0 rows. 5 legacy rows had wrong OMDb IDs. 4 of them are fixed in `ml/scripts/legacy_fixes.csv`, and The Spy (2019, a TV miniseries) is skipped. The 4 "Not found" rows (legacy 199, 361, 455, 497) stay on the manual-fix list for the Owner. Infinite scroll was checked in a browser: all 695 load in pages of 48 with no duplicates, and the server HTML has no comments. Every imported film has a poster, so the placeholder card was not seen with real data.
- 2026-12-17: Imported into Neon main as well: 695 films, 219 liked, 85 dated, 6 with a comment; a rerun changed 0 rows. Merged as PR #74 (f792662). On production, all 695 load by infinite scroll with no broken images. The 4 "Not found" rows remain for the Owner.
