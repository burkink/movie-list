import "server-only";

import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { isOwnerSession } from "@/lib/owner-gate";

export class NotOwnerError extends Error {
  constructor() {
    super("Only the Owner can do this.");
    this.name = "NotOwnerError";
  }
}

/** Every mutating server action calls this first. Returns the Owner's session or throws. */
export async function requireOwner() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !isOwnerSession(session, process.env.OWNER_GITHUB_ID)) {
    throw new NotOwnerError();
  }
  return session;
}
