# 03: Owner login

**What to build:** The Owner can log in with GitHub on production, on any preview deploy and locally, and the nav shows the logged-in state with a log-out action. Nobody else can create an account. Server code has a single guard that mutating actions use to require the Owner (spec §6.2, ADR 0002).

**Blocked by:** 02: Walking skeleton on Vercel

**Status:** ready-for-agent

**Owner setup (manual):** create two GitHub OAuth apps (production callback and `localhost` callback), and add `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `OWNER_GITHUB_ID` to Vercel and the local env file.

- [ ] Better Auth with the GitHub provider and the Drizzle adapter. Its tables live in Neon alongside the app tables.
- [ ] Signing in with any GitHub account other than `OWNER_GITHUB_ID` is refused before a user row is created, with a friendly message.
- [ ] Preview deploys can log in through the OAuth proxy plugin using the production callback.
- [ ] A `requireOwner()` guard exists, with tests: it passes for the Owner's session and throws for no session or another user.
- [ ] A Visitor's page HTML is identical whether or not the Owner is logged in elsewhere. Owner-only UI renders client-side after the session check, so public pages stay cacheable.
- [ ] An `.env.example` lists every auth variable by name.
