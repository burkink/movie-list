import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { oAuthProxy } from "better-auth/plugins";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import * as schema from "@/db/schema";
import { e2eAuthEnabled } from "@/lib/e2e-auth";
import { validateOwnerIdentity } from "@/lib/owner-gate";

// BETTER_AUTH_URL is the production URL on Vercel (Production and Preview) and
// http://localhost:3000 locally. Preview logins go through production's GitHub callback
// via the OAuth proxy, so only production and localhost need GitHub OAuth apps.
const productionURL = process.env.BETTER_AUTH_URL;

// Each deployment serves auth from its own host: production, this preview's URLs, or localhost.
const hosts = [
  productionURL && new URL(productionURL).host,
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
].filter((h): h is string => Boolean(h));

export const auth = betterAuth({
  baseURL: {
    allowedHosts: hosts.length > 0 ? hosts : ["localhost:3000"],
    fallback: productionURL,
  },
  trustedOrigins: hosts.map((h) => (h.startsWith("localhost") ? `http://${h}` : `https://${h}`)),
  database: drizzleAdapter(db(), { provider: "pg", schema }),
  user: {
    additionalFields: {
      githubId: { type: "string", required: false, input: false },
    },
    validateUserInfo: validateOwnerIdentity(process.env.OWNER_GITHUB_ID),
  },
  // For the Playwright test only: its seed script writes the one account. Sign-up never exists.
  emailAndPassword: { enabled: e2eAuthEnabled(process.env), disableSignUp: true },
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID ?? "",
      clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
    },
  },
  databaseHooks: {
    account: {
      create: {
        // Copy GitHub's user id onto the user row for requireOwner(). It can't come from
        // mapProfileToUser: Better Auth drops provider-profile values for input: false fields,
        // and input: true would let the client set it through update-user.
        after: async (account) => {
          if (account.providerId !== "github") return;
          await db().update(schema.user).set({ githubId: account.accountId }).where(eq(schema.user.id, account.userId));
        },
      },
    },
  },
  plugins: [
    oAuthProxy({ productionURL }),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;
