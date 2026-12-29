import type { Metadata } from "next";

import { PlotSearch } from "@/components/plot-search";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";

export const metadata: Metadata = {
  title: "Plot search · Movie List",
  description: "Find a film by describing its plot.",
};

export default function PlotSearchPage() {
  return (
    <>
      <SiteNav />
      <main id="top" className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        <div className="pt-16 pb-10 sm:pt-24">
          <h1 className="font-serif text-5xl leading-tight sm:text-7xl">Plot search</h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            Describe a film you half remember, or one you&rsquo;d like to see. Works in English.
          </p>
        </div>
        <PlotSearch />
        <p className="mt-16 max-w-prose border-t border-rule pt-6 text-sm text-muted">
          Plots are by{" "}
          <a
            href="https://en.wikipedia.org/wiki/Wikipedia:About"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4 hover:text-foreground"
          >
            Wikipedia&rsquo;s contributors
          </a>
          , shortened to one passage each, under{" "}
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4 hover:text-foreground"
          >
            CC BY-SA 4.0
          </a>
          . Each result links to its article.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
