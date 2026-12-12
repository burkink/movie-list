# web

The Movie List site: Next.js (App Router, Cache Components), Tailwind, Drizzle ORM on Neon Postgres. See `../.scratch/site-revamp/spec.md` for the design.

## Setup

Needs Node 24+ and pnpm (the version is pinned in `package.json`; `corepack enable` or `npm i -g pnpm` installs it).

```bash
pnpm install
cp .env.example .env.local   # then fill in DATABASE_URL (Neon dev branch)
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
| `pnpm db:generate` | Writes a new migration in `drizzle/` from `src/db/schema.ts` |
| `pnpm db:migrate` | Applies pending migrations to `DATABASE_URL` |

## Schema changes

Edit `src/db/schema.ts`, run `pnpm db:generate`, commit the new file in `drizzle/`, then `pnpm db:migrate` against the dev branch. Never edit a migration that has already been applied to production.
