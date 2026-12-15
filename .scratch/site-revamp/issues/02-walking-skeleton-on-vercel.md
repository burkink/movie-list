# 02: Walking skeleton on Vercel

**What to build:** A Visitor can open the new site on its `vercel.app` URL and see the editorial single page shell. It has the sticky anchor nav, a Hero and an About with placeholder copy, numbered empty sections (01 Recommendations, 02 Watched, 03 Stats), and a footer with "back to top". The theme follows the system setting with dark as the default, and there is a manual toggle. Headlines use the serif display face with an italic accent, and body text is Inter. The page reads at least one value from Neon, proving the database path end to end (spec §3, §4, §14 P1).

**Blocked by:** None (can start immediately)

**Status:** resolved

**Owner setup (manual, before or during):** create the Vercel project linked to the repo (root directory `web/`), create the Neon project in US East with a dev branch, and add `DATABASE_URL` to Vercel (production → main branch, preview → dev branch).

- [x] The Next.js (App Router, TypeScript strict) + Tailwind app lives in its own top-level folder of the monorepo and uses pnpm.
- [x] Drizzle schema and migrations create the app tables from spec §6.1. Running migrations against the Neon dev branch works from a clean checkout.
- [x] The page renders all section anchors, and the nav links scroll to them. The layout is responsive from mobile to desktop.
- [x] The theme toggle works, and the choice persists across reloads without a flash of the wrong theme.
- [x] Production deploys from `main`, and every PR gets a preview deploy wired to the Neon dev branch.
- [x] CI lints and typechecks the web app on PRs.

## Comments

- 2026-12-12: Migrations applied to the Neon dev branch (us-east-1). `pnpm build` prerenders `/` from Neon (revalidate 1 day, tag `watched`). Checked in a browser at 375 px and desktop: anchors scroll clear of the sticky nav, the theme toggle persists across reloads, and there is no sideways overflow. On mobile the nav links moved to a second row. Remaining: Vercel project and the preview deploy for this PR.
- 2026-12-12: Merged in PR #72 (dbce572). Owner migrated Neon main. The production deploy of the merge commit succeeded, which means the build read the watched count from Neon main. Viewed `movie-list-movie-list1.vercel.app` while signed in to Vercel: the page renders, "0 films so far" comes from Neon main, and there are no console errors. Without a Vercel login, that URL and the preview URLs redirect to Vercel's login (Deployment Protection), so Visitors can't see the site yet. Make a production domain public before cutover (ticket 18).
