import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";

import { PlotSearch } from "@/components/plot-search";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { db } from "@/db";
import { fetchReadyExamples } from "@/lib/plot-examples";
import { usesGemini } from "@/lib/plot-gemini";

export const metadata: Metadata = {
  title: "Plot search · Movie List",
  description: "Find a film by describing its plot.",
};

/**
 * Read for each visit, so the examples show as soon as the daily job has prepared them. Without the
 * database the page has no examples.
 */
async function readyExamples(): Promise<string[]> {
  await connection();
  return fetchReadyExamples(db()).catch((error: unknown) => {
    console.error("Plot examples: the list failed:", error instanceof Error ? error.name : "unknown error");
    return [];
  });
}

/** Where a search goes. Google is named only where Gemini is used (plot-search spec §6). */
async function SearchNote() {
  return usesGemini(await headers()) ? (
    <>
      Your search goes to Google&rsquo;s Gemini, and Google may use it to improve its products, so leave out personal
      details. This site doesn&rsquo;t store it. Results may contain spoilers.
    </>
  ) : (
    <>Results quote the plot, so they may contain spoilers. Searches aren&rsquo;t stored.</>
  );
}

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
        <PlotSearch
          examples={readyExamples()}
          note={
            <Suspense>
              <SearchNote />
            </Suspense>
          }
        />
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
          , shortened or summarised here, under{" "}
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
