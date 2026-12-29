import "server-only";

import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";

import * as schema from "./schema";

let client: NeonHttpDatabase<typeof schema> | undefined;

/** Lazily connects so that importing this module never needs DATABASE_URL. */
export function db(): NeonHttpDatabase<typeof schema> {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL is not set. Copy web/.env.example to web/.env.local and fill it in.");
    }
    // The driver sends SQL over fetch. During prerendering, `next build` saves fetch responses in
    // .next/cache, no cache tag clears them, and a build soon after would prerender old rows.
    client = drizzle(neon(url, { fetchOptions: { cache: "no-store" } }), { schema });
  }
  return client;
}
