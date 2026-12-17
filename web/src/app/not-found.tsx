import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";

export const metadata: Metadata = { title: "Not found · Movie List" };

export default function NotFound() {
  return (
    <>
      <SiteNav />
      <main id="top" className="mx-auto max-w-6xl px-5 py-24 sm:px-8 sm:py-32">
        <p className="font-mono text-xs tracking-widest text-muted uppercase">404</p>
        <h1 className="mt-6 font-serif text-5xl leading-tight sm:text-7xl">Not in the list.</h1>
        <p className="mt-6 max-w-xl text-lg text-muted">This page, or this film, isn&rsquo;t here.</p>
        <div className="mt-10 flex flex-wrap gap-3 text-sm">
          <Link href="/watched" className="rounded-full border border-rule px-4 py-2 text-foreground hover:bg-surface">
            All watched films
          </Link>
          <Link href="/" className="rounded-full px-4 py-2 text-muted hover:text-foreground">
            Main page
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
