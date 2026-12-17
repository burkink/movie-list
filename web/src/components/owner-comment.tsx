import { getCommentForOwner } from "@/lib/films";

/** The Owner's comment, rendered per request inside a Suspense boundary. Visitors get nothing. */
export async function OwnerComment({ tmdbId }: { tmdbId: number }) {
  const comment = await getCommentForOwner(tmdbId);
  if (!comment) return null;
  return (
    <section aria-label="My note" className="rounded-lg border border-rule p-4">
      <p className="font-mono text-xs tracking-widest text-muted uppercase">My note · only you see this</p>
      <p className="mt-2 whitespace-pre-line text-foreground">{comment}</p>
    </section>
  );
}
