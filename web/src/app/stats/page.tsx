import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { StatsBoard } from "@/components/stats-charts";
import { getStats } from "@/lib/stats";
import { getWatchedCount } from "@/lib/watched";

export const metadata: Metadata = {
  title: "Stats · Movie List",
  description: "What I watch, and when: films per month, genres, release decades and top directors.",
};

export default async function StatsPage() {
  const [stats, total] = await Promise.all([getStats(), getWatchedCount()]);

  return (
    <>
      <SiteNav />
      <main id="top" className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        <div className="pt-16 pb-10 sm:pt-24">
          <Link href="/" className="text-sm text-muted transition-colors hover:text-foreground">
            ← Back to the main page
          </Link>
          <h1 className="mt-6 font-serif text-5xl leading-tight sm:text-7xl">Stats</h1>
        </div>
        <StatsBoard stats={stats} total={total} />
      </main>
      <SiteFooter />
    </>
  );
}
