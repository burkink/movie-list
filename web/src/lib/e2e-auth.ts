/**
 * Whether the test-only password login exists (ticket 17). The Playwright test can't go through
 * GitHub, so `pnpm e2e` sets E2E_AUTH=1. Never on Vercel, which always sets VERCEL, even if
 * someone adds E2E_AUTH there.
 */
export function e2eAuthEnabled(env: Record<string, string | undefined>): boolean {
  return env.E2E_AUTH === "1" && !env.VERCEL;
}
