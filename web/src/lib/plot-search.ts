// What a Plot search asks and answers (plot-search spec §6, §8). No server-only imports, so the page
// and the route handler share it.
import type { Refusal } from "@/lib/plot-limits";

export const DESCRIPTION_MIN = 3;
export const DESCRIPTION_MAX = 300;

/** Films on the page, out of the 30 candidates the API finds. */
export const MATCHES = 15;

/**
 * Searches anyone can open without using up a real one. A new one appears on the page once the daily
 * job has prepared it (lib/plot-examples.ts).
 */
export const PLOT_EXAMPLES: readonly string[] = [
  "Someone relives the same day",
  "Heist with a twist ending",
  "The narrator can't be trusted",
  "Romance in New York in winter, a twist but a happy ending",
  "A magic spell that goes wrong",
  "Lonely person falls in love with an AI",
];

// The filters the page offers, taken from the Plot index. Languages have at least 40 films in it.
export const PLOT_DECADES = Array.from({ length: 14 }, (_, i) => 2020 - i * 10);

export const PLOT_GENRES = [
  "Action",
  "Adventure",
  "Animation",
  "Biography",
  "Comedy",
  "Crime",
  "Documentary",
  "Drama",
  "Family",
  "Fantasy",
  "History",
  "Horror",
  "Musical",
  "Mystery",
  "Romance",
  "Science fiction",
  "Sport",
  "Thriller",
  "War",
  "Western",
] as const;

export const PLOT_LANGUAGES: Readonly<Record<string, string>> = {
  ar: "Arabic",
  zh: "Chinese",
  cs: "Czech",
  da: "Danish",
  nl: "Dutch",
  en: "English",
  fi: "Finnish",
  fr: "French",
  de: "German",
  el: "Greek",
  he: "Hebrew",
  hu: "Hungarian",
  it: "Italian",
  ja: "Japanese",
  ko: "Korean",
  no: "Norwegian",
  fa: "Persian",
  pl: "Polish",
  ro: "Romanian",
  ru: "Russian",
  es: "Spanish",
  sv: "Swedish",
  tr: "Turkish",
  uk: "Ukrainian",
};

export type PlotSearchInput = {
  description: string;
  decade: number | null;
  genre: string | null;
  language: string | null;
  /** Leaves out the boost for well-known films. */
  hiddenGems: boolean;
};

/** A Film as a result: public columns only, never Watchlist status or Dismissals. */
export type PlotMatch = {
  tmdbId: number;
  title: string;
  year: number | null;
  posterPath: string | null;
  watched: boolean;
  /** Why it fits, by Gemini. Null where Gemini wasn't used or didn't get to it. */
  reason: string | null;
  /** The part of the plot that fits best, from Wikipedia. Shown when there is no reason. */
  passage: string;
  articleUrl: string;
};

/** The answer to a search that found films or none: one of these as JSON on each line. */
export type PlotSearchEvent =
  | {
      type: "start";
      /** How many matches will follow. */
      expected: number;
      /** Seconds until this person can search again. Null for the Owner. */
      waitSeconds: number | null;
    }
  | { type: "match"; match: PlotMatch }
  /** The last line. `incomplete`: TMDB didn't answer for some films, so better matches may be missing. */
  | { type: "done"; incomplete: boolean };

/** Why there is no list, sent as JSON with an error status. */
export type PlotSearchProblem =
  | Refusal
  | { reason: "invalid"; message: string }
  /** The search counted, so a Visitor has to wait before trying again. */
  | { reason: "failed"; message: string; waitSeconds: number | null };

/** Length as the API counts it: an emoji is one character. */
export const descriptionLength = (text: string) => [...text.trim()].length;

/** Check what the browser sent. Null if it isn't a search the page could have made. */
export function parsePlotSearch(raw: unknown): PlotSearchInput | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { description, decade, genre, language, hiddenGems } = raw as Record<string, unknown>;
  if (typeof description !== "string" || !description.isWellFormed()) return null;
  const length = descriptionLength(description);
  if (length < DESCRIPTION_MIN || length > DESCRIPTION_MAX) return null;
  if (decade !== null && !PLOT_DECADES.includes(decade as number)) return null;
  if (genre !== null && !(PLOT_GENRES as readonly unknown[]).includes(genre)) return null;
  if (language !== null && !(typeof language === "string" && Object.hasOwn(PLOT_LANGUAGES, language))) return null;
  if (typeof hiddenGems !== "boolean") return null;
  return {
    description: description.trim(),
    decade: decade as number | null,
    genre: genre as string | null,
    language,
    hiddenGems,
  };
}
