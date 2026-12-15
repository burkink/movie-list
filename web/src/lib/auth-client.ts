"use client";

import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import type { auth } from "@/lib/auth";

// Same-origin: each deployment talks to its own /api/auth.
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>()],
});
