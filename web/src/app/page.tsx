import Link from "next/link";

import { OutdatedIndexNote } from "@/components/outdated-index-note";
import { OverdueFilmsNote } from "@/components/overdue-films-note";
import { Recommendations } from "@/components/recommendations";
import { Section } from "@/components/section";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { WatchedPreview } from "@/components/watched-preview";
import { WatchlistSection } from "@/components/watchlist-section";
import { getRecRow } from "@/lib/recs";
import { getRecentWatched, getWatchedCount } from "@/lib/watched";

export default async function Home() {
  const [watchedCount, recent, forYou, newReleases] = await Promise.all([
    getWatchedCount(),
    getRecentWatched(),
    getRecRow("als"),
    getRecRow("tmdb_new"),
  ]);

  return (
    <>
      <SiteNav />
      <main className="mx-auto max-w-6xl px-5 sm:px-8">
        <section id="top" aria-label="Introduction" className="py-20 sm:py-32">
          <p className="font-mono text-xs tracking-widest text-muted uppercase">A personal film log</p>
          <h1 className="mt-6 max-w-4xl font-serif text-5xl leading-[1.05] sm:text-7xl lg:text-8xl">
            Films I&rsquo;ve watched, and <em className="text-muted">what to watch next</em>.
          </h1>
          <p className="mt-8 max-w-xl text-lg text-muted">
            For years I&rsquo;ve kept a list of the films I watch. This is that list, with a 👍 on the ones I liked and
            recommendations based on it.
          </p>
        </section>

        <Section id="recommendations" number="01" title={<>Recommendations</>}>
          <OverdueFilmsNote />
          <OutdatedIndexNote />
          <Recommendations forYou={forYou} newReleases={newReleases} />
        </Section>

        <WatchlistSection />

        <Section id="watched" number="02" title={<>Watched</>}>
          <p className="mb-10">
            <span className="font-serif text-3xl text-foreground">{watchedCount}</span>{" "}
            {watchedCount === 1 ? "film" : "films"} so far. The latest:
          </p>
          <WatchedPreview films={recent} total={watchedCount} />
        </Section>

        <Section id="about" title={<>About</>}>
          <div className="max-w-xl space-y-4">
            <p>
              This is a pet project. It began as a spreadsheet of films I&rsquo;d seen and slowly turned into a site.
            </p>
            <p>
              I watch a bit of everything, from silent films to new releases, but mostly drama and comedy. The directors
              I&rsquo;ve watched most are Martin Scorsese, the Coen brothers, Quentin Tarantino and Hayao Miyazaki. About one
              film in three gets a 👍. The rest of the numbers are on the{" "}
              <Link href="/stats" className="text-foreground underline underline-offset-4">
                stats page
              </Link>
              .
            </p>
            <p>
              The recommendations grow out of the same list. One row compares my taste with millions of ratings from
              MovieLens. The other looks for newer films similar to the ones I liked recently.
            </p>
          </div>
        </Section>
      </main>

      <SiteFooter />
    </>
  );
}
