# 06: Film page and modal

**What to build:** Clicking any Film card opens its details as a modal over the page. The URL changes to the Film's own page, which also renders as a full page when visited directly or shared. It shows the poster or placeholder, year, runtime, genres, directors, top cast, TMDB score, overview and the embedded trailer. For a Watched film it also shows the Liked verdict and watch date, plus the comment for the Owner only (spec §4).

**Blocked by:** 04: Import the 700 films and show them in 02 Watched

**Status:** resolved

- [x] The modal opens from Watched cards (and later from every other card type), using intercepting routes. Closing it returns to the same scroll position.
- [x] A direct visit to a Film's URL renders the full page with proper title and description metadata.
- [x] The trailer embed loads only when the Film has a trailer key. There's no layout jump when it doesn't.
- [x] The comment is visible only to a logged-in Owner and is never sent to a Visitor.
- [x] Unknown TMDB IDs return a 404 page.

## Comments

- 2026-12-17: The `@modal` slot intercepts `/film/[tmdbId]` with a native `<dialog>`, and closing calls `router.back()`. Next keeps the closed route mounted but hidden (React Activity), so the dialog closes itself in its effect cleanup. Otherwise the hidden dialog kept the page from scrolling. Checked on `/watched` with 96 loaded cards: Escape, backdrop, the close button and browser back all return to the same scroll position with every card still loaded, and forward reopens the modal. The comment renders in a per-request Suspense hole that checks for the Owner session (with no database call when there is no session cookie). As Owner the note shows; visitor HTML never contains it. **Known limit:** with Cache Components, the first request for an unknown id streams the not-found page with status 200 and `noindex`. Later requests are served as a real 404 from the cache. A real 404 on the first request would need a database lookup in the proxy. Trailers load behind a click (youtube-nocookie), so opening a film loads no YouTube player.
- 2026-12-17: Merged as PR #77 (6f13b5b). On production: a card on /watched opens the modal (Nuremberg, with the tab title and trailer), the close button returns to the same scroll position and the page scrolls, and /film/643 renders directly. Signed in as the Owner, the note shows. The logged-out case was checked locally only, because Vercel Deployment Protection blocks anonymous requests to production.
