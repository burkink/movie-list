import { TmdbAttribution } from "@/components/tmdb-attribution";

/** Shared footer: site name, back to top, and the one TMDB attribution on each page. */
export function SiteFooter() {
  return (
    <footer className="border-t border-rule">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-8 text-sm text-muted sm:px-8">
        <div className="flex items-center justify-between">
          <span>
            Movie <em className="font-serif text-base">List</em>
          </span>
          <a href="#top" className="transition-colors hover:text-foreground">
            Back to top ↑
          </a>
        </div>
        <TmdbAttribution />
      </div>
    </footer>
  );
}
