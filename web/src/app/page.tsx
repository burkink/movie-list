import { Section } from "@/components/section";
import { SiteNav } from "@/components/site-nav";
import { getWatchedCount } from "@/lib/watched";

// Placeholder copy: the Owner writes the real Hero and About text.
export default async function Home() {
  const watchedCount = await getWatchedCount();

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
          <p>
            <span className="font-serif text-3xl text-foreground">{watchedCount}</span>{" "}
            {watchedCount === 1 ? "film" : "films"} so far. The full list arrives with the data import.
          </p>
        </Section>

        <Section id="stats" number="03" title={<>Stats</>}>
          <p>Charts of what I watch, and when, will live here.</p>
        </Section>

        <Section id="about" title={<>About</>}>
          <p className="max-w-xl">Placeholder bio. Who I am and how I pick films.</p>
        </Section>
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-8 text-sm text-muted sm:px-8">
          <span>
            Movie <em className="font-serif text-base">List</em>
          </span>
          <a href="#top" className="transition-colors hover:text-foreground">
            Back to top ↑
          </a>
        </div>
      </footer>
    </>
  );
}
