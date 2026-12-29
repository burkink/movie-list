import Link from "next/link";

import { AuthControls } from "./auth-controls";
import { ThemeToggle } from "./theme-toggle";

export const NAV_LINKS = [
  { href: "/#recommendations", label: "Recommendations" },
  { href: "/search", label: "Plot search" },
  { href: "/#watched", label: "Watched" },
  { href: "/stats", label: "Stats" },
  { href: "/#about", label: "About" },
] as const;

export function SiteNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-background/85 backdrop-blur">
      <nav
        aria-label="Sections"
        className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 px-5 pt-3 sm:h-14 sm:flex-nowrap sm:pt-0 sm:px-8"
      >
        <Link href="/#top" className="shrink-0 font-serif text-xl leading-none">
          Movie <em>List</em>
        </Link>
        <ul className="order-last -mx-1 flex w-[calc(100%+0.5rem)] items-center justify-between overflow-x-auto py-1.5 text-[13px] whitespace-nowrap text-muted max-[389px]:text-xs sm:order-none sm:mx-0 sm:w-auto sm:flex-1 sm:overflow-visible sm:text-sm sm:justify-center sm:gap-1 sm:py-0">
          {NAV_LINKS.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="block rounded-full px-1 py-1.5 transition-colors hover:text-foreground sm:px-2 md:px-3">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <AuthControls />
        </div>
      </nav>
    </header>
  );
}
