import "server-only";

import { getSessionCookie } from "better-auth/cookies";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { isOwnerSession } from "@/lib/owner-gate";

export class NotOwnerError extends Error {
  constructor() {
    super("Only the Owner can do this.");
    this.name = "NotOwnerError";
  }
}

/** For public routes that do more for the Owner. Visitors have no session cookie, so they never cost a session query. */
export async function isOwnerRequest(request: Request): Promise<boolean> {
  if (!getSessionCookie(request)) return false;
  const session = await auth.api.getSession({ headers: request.headers });
  return isOwnerSession(session, process.env.OWNER_GITHUB_ID);
}

/** Every mutating server action calls this first. Returns the Owner's session or throws. */
export async function requireOwner() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isOwnerSession(session, process.env.OWNER_GITHUB_ID)) {
    throw new NotOwnerError();
  }
  return session;
}
