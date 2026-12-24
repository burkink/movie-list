import { OverdueFilmsNote } from "@/components/overdue-films-note";
import { Recommendations } from "@/components/recommendations";
import { Section } from "@/components/section";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { WatchedPreview } from "@/components/watched-preview";
import { WatchlistSection } from "@/components/watchlist-section";
import { getRecRow } from "@/lib/recs";
import { getRecentWatched, getWatchedCount } from "@/lib/watched";

// Placeholder copy: the Owner writes the real Hero and About text.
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
            Placeholder intro. A few sentences about why this list exists and how the recommendations are made.
          </p>
        </section>

        <Section id="recommendations" number="01" title={<>Recommendations</>}>
          <OverdueFilmsNote />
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
          <p className="max-w-xl">Placeholder bio. Who I am and how I pick films.</p>
        </Section>
      </main>

      <SiteFooter />
    </>
  );
}
