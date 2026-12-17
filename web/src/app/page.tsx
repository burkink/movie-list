import { Section } from "@/components/section";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { BarChart, MonthChart, StatsLegend } from "@/components/stats-charts";
import { WatchedPreview } from "@/components/watched-preview";
import { getStats } from "@/lib/stats";
import { TOP_DIRECTORS } from "@/lib/stats-query";
import { getRecentWatched, getWatchedCount } from "@/lib/watched";

// Placeholder copy: the Owner writes the real Hero and About text.
export default async function Home() {
  const [watchedCount, recent, stats] = await Promise.all([getWatchedCount(), getRecentWatched(), getStats()]);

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
          <p>Two rows of picks will live here: For you, and New releases.</p>
        </Section>

        <Section id="watched" number="02" title={<>Watched</>}>
          <p className="mb-10">
            <span className="font-serif text-3xl text-foreground">{watchedCount}</span>{" "}
            {watchedCount === 1 ? "film" : "films"} so far. The latest:
          </p>
          <WatchedPreview films={recent} total={watchedCount} />
        </Section>

        <Section id="stats" number="03" title={<>Stats</>}>
          <p className="max-w-xl">
            What I watch, and when. Each bar counts films I&rsquo;ve watched, with the ones I liked at its base.
          </p>
          <div className="mt-5">
            <StatsLegend />
          </div>
          <div className="mt-12 space-y-16">
            <MonthChart months={stats.months} total={watchedCount} earlier={stats.earlier} />
            <div className="grid gap-16 lg:grid-cols-2 lg:gap-x-12">
              <BarChart title="Genre mix" note="A film can have several genres." head="Genre" rows={stats.genres} />
              <div className="space-y-16">
                <BarChart title="Release decades" head="Decade" rows={stats.decades} />
                <BarChart
                  title="Top directors"
                  note={`The ${TOP_DIRECTORS} I\u2019ve watched most. Co-directors each get the film.`}
                  head="Director"
                  rows={stats.directors}
                />
              </div>
            </div>
          </div>
        </Section>

        <Section id="about" title={<>About</>}>
          <p className="max-w-xl">Placeholder bio. Who I am and how I pick films.</p>
        </Section>
      </main>

      <SiteFooter />
    </>
  );
}
