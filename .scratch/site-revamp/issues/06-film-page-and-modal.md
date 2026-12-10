# 06: Film page and modal

**What to build:** Clicking any Film card opens its details as a modal over the page. The URL changes to the Film's own page, which also renders as a full page when visited directly or shared. It shows the poster or placeholder, year, runtime, genres, directors, top cast, TMDB score, overview and the embedded trailer. For a Watched film it also shows the Liked verdict and watch date, plus the comment for the Owner only (spec §4).

**Blocked by:** 04: Import the 700 films and show them in 02 Watched

**Status:** ready-for-agent

- [ ] The modal opens from Watched cards (and later from every other card type), using intercepting routes. Closing it returns to the same scroll position.
- [ ] A direct visit to a Film's URL renders the full page with proper title and description metadata.
- [ ] The trailer embed loads only when the Film has a trailer key. There's no layout jump when it doesn't.
- [ ] The comment is visible only to a logged-in Owner and is never sent to a Visitor.
- [ ] Unknown TMDB IDs return a 404 page.
