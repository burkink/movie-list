# Neon Postgres, with login handled by Better Auth

The site's data lives in Neon's free Postgres, and the Owner logs in through Better Auth with GitHub OAuth, allowlisted to one GitHub user ID. We picked Neon over Supabase even though Supabase bundles auth and file storage, because Supabase pauses free projects after a week without activity, and an app that exists for one person goes quiet for weeks at a time.

## Considered Options

- **Supabase**: Postgres, auth, row-level security and storage in one service. Rejected for the weekly pausing, which would need a keep-alive cron to work around.
- **Turso or Cloudflare D1 (SQLite)**: generous free tiers, but weaker for the analytics SQL behind the stats charts.
- **Auth.js (NextAuth v5)**: the first choice for login. Dropped before building because v5 is still in beta, and since September 2025 its maintainers (now the Better Auth team) recommend Better Auth for new projects and only ship security fixes for Auth.js.

## Consequences

- Access control lives in the Next.js server code, not in database row-level security. Better Auth's `validateUserInfo` hook refuses any GitHub account that isn't the Owner's, before a user row exists, and every mutating server action checks the session again.
- Better Auth keeps its own `user`, `session`, `account` and `verification` tables in Neon, alongside the app's tables.
- The trained model can't live in Supabase Storage, which is why it is built into the API image ([0004](./0004-model-baked-into-api-image.md)).
