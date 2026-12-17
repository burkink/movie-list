import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { WatchedGrid } from "@/components/watched-grid";
import { getWatchedCount, getWatchedPage } from "@/lib/watched";

export const metadata: Metadata = {
  title: "Watched · Movie List",
  description: "Every film I have watched, most recent first.",
};

export default async function WatchedPage() {
  const [watchedCount, firstPage] = await Promise.all([getWatchedCount(), getWatchedPage(null)]);

  return (
    <>
      <SiteNav />
      <main id="top" className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        <div className="py-16 sm:py-24">
          <Link href="/#watched" className="text-sm text-muted transition-colors hover:text-foreground">
            ← Back to the main page
          </Link>
          <h1 className="mt-6 font-serif text-5xl leading-tight sm:text-7xl">Watched</h1>
          <p className="mt-6 text-muted">
            <span className="font-serif text-3xl text-foreground">{watchedCount}</span>{" "}
            {watchedCount === 1 ? "film" : "films"}, most recent first.
          </p>
        </div>
        <WatchedGrid initial={firstPage} />
      </main>
      <SiteFooter />
    </>
  );
}
