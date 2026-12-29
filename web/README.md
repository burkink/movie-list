# web

The Movie List site: Next.js (App Router, Cache Components), Tailwind, Drizzle ORM on Neon Postgres. See `../.scratch/site-revamp/spec.md` for the design.

## Setup

Needs Node 24+ and pnpm (the version is pinned in `package.json`; `corepack enable` or `npm i -g pnpm` installs it).

```bash
pnpm install
cp .env.example .env.local   # then fill in every variable (see the comments in the file)
pnpm db:migrate              # apply drizzle/ migrations to that database
pnpm dev
```

## Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev` / `build` / `start` | Next.js |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | Generates route types, then `tsc --noEmit` |
| `pnpm test` | Vitest, including the migrations applied to an in-memory Postgres (PGlite) |
| `pnpm e2e` | The Playwright smoke test, against a throwaway database (see below) |
| `pnpm db:generate` | Writes a new migration in `drizzle/` from `src/db/schema.ts` |
| `pnpm db:migrate` | Applies pending migrations to `DATABASE_URL` |

## Schema changes

Edit `src/db/schema.ts`, run `pnpm db:generate`, commit the new file in `drizzle/`, then `pnpm db:migrate` against the dev branch. Never edit a migration that has already been applied to production.

## Browser test

Three Playwright tests (`e2e/smoke.spec.ts`) run on every pull request. In one, the Owner logs in, finds a film with ⌘K, marks it watched, sees it first in Watched, presses Refresh and sees both rows. In the second, the Owner saves and dismisses films from a Plot search that Gemini explains, and from an example. In the third, a Visitor runs one without Gemini, sees none of that, and then has to wait, but can still open an example. They use a production build, real TMDB and a new Neon branch that is deleted afterwards. A small stand-in (`e2e/fake-rec-api.mjs`) plays the API on Cloud Run and Gemini.

- **Login**: `pnpm e2e` sets `E2E_AUTH=1`, which turns on a password login for the account that `e2e/seed.mjs` creates. It stays off on Vercel even if someone sets the variable there (`src/lib/e2e-auth.ts`).
- **GitHub**: the variable `NEON_E2E_PROJECT_ID` and the secrets `NEON_E2E_API_KEY` and `TMDB_API_KEY`. The Neon project is separate, empty and used for nothing else, and the key is limited to it, so the test can't reach the site's data.
- **When it fails**: download the `playwright` artifact from the run and open the trace with `pnpm exec playwright show-trace <trace.zip>`.
- **Locally**: create an empty branch in that Neon project, then `E2E_DATABASE_URL='<its address>' pnpm e2e`. It needs Chrome, and the seed refuses a database that already has data.

## Keeping TMDB details fresh

TMDB's terms allow its data to be stored for 6 months. Vercel calls `/api/cron/refresh-films` once a day (`schedules` in `vercel.json`; schedules start switched off on previews), and it fetches details older than 5 months again. It needs `CRON_SECRET` in the Vercel project's Production variables; without it every call gets a 401. If Films stay out of date for two weeks, the Owner sees a note above the recommendations. To run it by hand or see past runs: Vercel project → Schedules → `refresh-films` → Run Schedule. Keep that name: renaming it starts a new history.

## Example Plot searches

Vercel calls `/api/cron/prepare-plot-examples` once a day, like `refresh-films`. When the API has a new Plot index, or `PLOT_EXAMPLES` in `src/lib/plot-search.ts` has a new entry, it searches again, asks Gemini, and stores the results in `plot_examples`. An example that fails keeps its old results, and the run answers 500 and tries again the next day. To run it by hand: Vercel project → Schedules → `prepare-plot-examples` → Run Schedule. It needs `CRON_SECRET` and `GEMINI_API_KEY`.

## Monthly Plot index

Vercel calls `/api/cron/build-plot-index` on the 1st of each month, at a time that lets the build finish before the examples are prepared. It only starts the workflow on GitHub, with `GITHUB_WORKFLOW_TOKEN`. The [main README](../README.md#monthly-plot-index) covers the build, the token and what stops a bad index. When the live index is over 6 weeks old, `OutdatedIndexNote` tells the Owner on the main page (`src/lib/plot-index.ts`).

## Login

Only the Owner can log in: Better Auth with GitHub, refused for any GitHub id other than `OWNER_GITHUB_ID` (`src/lib/owner-gate.ts`). Mutating server actions and the Refresh endpoint (`src/app/api/refresh/[row]`) call `requireOwner()` (`src/lib/require-owner.ts`).

- **Local**: a GitHub OAuth app with callback `http://localhost:3000/api/auth/callback/github`, and `BETTER_AUTH_URL=http://localhost:3000`.
- **Production**: a second GitHub OAuth app with callback `<production URL>/api/auth/callback/github`.
- **Previews**: no OAuth app of their own. With `BETTER_AUTH_URL` set to the production URL, the OAuth proxy plugin sends the GitHub round trip through production and hands the session back to the preview. Production and Preview must share `BETTER_AUTH_SECRET`.

## Gemini in Plot search

`src/lib/plot-gemini.ts` asks Gemini to pick and explain the results. It needs `GEMINI_API_KEY`, and it is used only when Vercel says that the request comes from an allowed country ([ADR 0007](../docs/adr/0007-gemini-free-tier-for-public-search.md)). Locally there is no country, so searches show passages. To see reasons, send `x-vercel-ip-country: US` with the request.
