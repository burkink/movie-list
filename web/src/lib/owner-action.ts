import "server-only";

// The wrapper every Owner server action runs in: requireOwner() first, then expected failures
// become a message for the UI instead of an error page.
import { NotOwnerError, requireOwner } from "@/lib/require-owner";
import { TmdbError } from "@/lib/tmdb";

export type ActionResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** A problem with the Owner's input or request, shown to them as it is. */
export class InputError extends Error {}

/** The message to show the Owner for a failure: expected ones as they are, others generically. */
export function messageFor(error: unknown): string {
  if (error instanceof NotOwnerError || error instanceof InputError) return error.message;
  if (error instanceof TmdbError) {
    console.error(error.message);
    return "TMDB didn't answer. Please try again.";
  }
  console.error("Owner action failed", error);
  return "Something went wrong. Please try again.";
}

/** Runs `fn` for the Owner only, turning expected failures into a message for the UI. */
export async function asOwner<T>(fn: (ownerId: string) => Promise<T>): Promise<ActionResult<T>> {
  try {
    await requireOwner();
    const ownerId = process.env.OWNER_GITHUB_ID!; // requireOwner() checked it is set
    return { ok: true, value: await fn(ownerId) };
  } catch (error) {
    return { ok: false, error: messageFor(error) };
  }
}

/** A TMDB film ID from the browser, or an InputError. */
export function tmdbIdOf(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 999_999_999) {
    throw new InputError("That isn't a TMDB film.");
  }
  return value;
}
