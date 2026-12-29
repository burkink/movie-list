"use server";

import { db } from "@/db";
import { type ActionResult, asOwner } from "@/lib/owner-action";
import { fetchOutdatedIndex } from "@/lib/plot-index";

/** When the live Plot index was built, if it should have been replaced by now. For the note on the main page. */
export async function getOutdatedIndex(): Promise<ActionResult<string | null>> {
  return asOwner(() => fetchOutdatedIndex(db()));
}
