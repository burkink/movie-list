import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

const digest = (text: string) => createHash("sha256").update(text).digest();

/** True for Vercel's own call. With no CRON_SECRET set, nobody gets in. */
export function isCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const sent = request.headers.get("authorization");
  return Boolean(secret && sent && timingSafeEqual(digest(sent), digest(`Bearer ${secret}`)));
}
