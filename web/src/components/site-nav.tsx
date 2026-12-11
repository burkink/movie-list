import { ThemeToggle } from "./theme-toggle";

export const NAV_LINKS = [
  { href: "#recommendations", label: "Recommendations" },
  { href: "#watched", label: "Watched" },
  { href: "#stats", label: "Stats" },
  { href: "#about", label: "About" },
] as const;

export function SiteNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-background/85 backdrop-blur">
      <nav aria-label="Sections" className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-5 sm:px-8">
        <a href="#top" className="shrink-0 font-serif text-xl leading-none">
          Movie <em>List</em>
        </a>
        <ul className="-mx-2 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-2 text-sm text-muted [scrollbar-width:none] sm:justify-center">
          {NAV_LINKS.map((link) => (
            <li key={link.href} className="shrink-0">
              <a href={link.href} className="rounded-full px-3 py-1.5 transition-colors hover:text-foreground">
                {link.label}
              </a>
            </li>
          ))}
        </ul>
        <ThemeToggle />
      </nav>
    </header>
  );
}
