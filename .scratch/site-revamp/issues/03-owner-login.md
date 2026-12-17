# 03: Owner login

**What to build:** The Owner can log in with GitHub on production, on any preview deploy and locally, and the nav shows the logged-in state with a log-out action. Nobody else can create an account. Server code has a single guard that mutating actions use to require the Owner (spec §6.2, ADR 0002).

**Blocked by:** 02: Walking skeleton on Vercel

**Status:** resolved

**Owner setup (manual):** create two GitHub OAuth apps (production callback and `localhost` callback), and add `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `OWNER_GITHUB_ID` to Vercel and the local env file.

- [x] Better Auth with the GitHub provider and the Drizzle adapter. Its tables live in Neon alongside the app tables.
- [x] Signing in with any GitHub account other than `OWNER_GITHUB_ID` is refused before a user row is created, with a friendly message.
- [x] Preview deploys can log in through the OAuth proxy plugin using the production callback.
- [x] A `requireOwner()` guard exists, with tests: it passes for the Owner's session and throws for no session or another user.
- [x] A Visitor's page HTML is identical whether or not the Owner is logged in elsewhere. Owner-only UI renders client-side after the session check, so public pages stay cacheable.
- [x] An `.env.example` lists every auth variable by name.

## Comments

- 2026-12-15: Logging in locally with GitHub works end to end. The user row gets `github_id` from the GitHub account row through an `account.create.after` hook: `mapProfileToUser` cannot set an `input: false` field, and `input: true` would let the client write it. Logging out works. `/` stays statically prerendered (no session state in the server HTML). The refusal path (`validateUserInfo`, error `not_owner`, notice in the page) is unit-tested and the notice was checked in a browser. It has not been tried with a second GitHub account.
- 2026-12-15: Merged in PR #73 (5063b42) after migrating Neon main. Login checked on all three targets:
  - production: user created on Neon main with `github_id` 74071301
  - this PR's preview, through the OAuth proxy: the session landed on the Neon dev branch, and main was untouched during the proxy round trip
  - localhost

  The first preview attempt failed for two reasons, both now fixed: the auth variables were set for Production only, and production had no `/api/auth` route until this PR was merged. Preview logins therefore need a production deploy that already has auth. Refusing a second GitHub account is unit-tested only; no second real account was tried.
