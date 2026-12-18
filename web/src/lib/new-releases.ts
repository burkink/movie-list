// Ranking and sampling for the New-releases row (spec §5.2, ticket 11). Pure functions, so the
// rules are tested without TMDB or a database.
import { parseReleaseDate } from "@/lib/tmdb-map";

export const NEW_RELEASES = {
  /** The most recent Liked Watched films used as seeds. 5 gave too few 2024+ films (ticket 11). */
  seeds: 30,
  /** Only films released in this year or later. Moves with the MovieLens cutoff (ADR 0005). */
  minYear: 2024,
  /** Sample from this many of the best-ranked candidates. */
  pool: 40,
  /** Films in a row. */
  size: 12,
  /** Softmax temperature on normalised scores, as for the For-you row (spec §5.1). */
  temperature: 0.1,
  /** Films in this many recent Batches are only used to fill the row up to `size`. */
  recentBatches: 3,
} as const;

/** One TMDB `/movie/{id}/recommendations` result, the fields we read. */
export type TmdbRecommendation = {
  id: number;
  title?: string | null;
  release_date?: string | null;
  vote_average?: number | null;
};

export type Candidate = { tmdbId: number; seedHits: number; voteAverage: number; score: number };

/**
 * Pool the recommendations of every seed, keep films released in `minYear` or later that aren't
 * excluded, and rank them by `seed_hits × vote_average`: films several of the Owner's likes point to
 * come first.
 */
export function rankCandidates(
  perSeed: TmdbRecommendation[][],
  excluded: ReadonlySet<number>,
  minYear: number = NEW_RELEASES.minYear,
): Candidate[] {
  const byId = new Map<number, { seedHits: number; voteAverage: number }>();
  for (const results of perSeed) {
    const seen = new Set<number>(); // a seed counts once per film, even if TMDB repeats it
    for (const r of results) {
      if (seen.has(r.id) || excluded.has(r.id)) continue;
      seen.add(r.id);
      const date = parseReleaseDate(r.release_date);
      if (!date || Number(date.slice(0, 4)) < minYear) continue;
      const known = byId.get(r.id);
      if (known) known.seedHits += 1;
      else byId.set(r.id, { seedHits: 1, voteAverage: r.vote_average ?? 0 });
    }
  }
  return [...byId]
    .map(([tmdbId, c]) => ({ tmdbId, ...c, score: c.seedHits * c.voteAverage }))
    .sort((a, b) => b.score - a.score || b.seedHits - a.seedHits || a.tmdbId - b.tmdbId);
}

/** A small seedable random source in [0, 1), so tests can fix the draw. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draw `n` items without replacement, with weights `exp((score / max - 1) / temperature)`. Scores
 * are normalised by the best one, so the weights don't depend on the scale. If no score is
 * positive, every item is equally likely. The result keeps the input order.
 */
export function sampleWeighted<T extends { score: number }>(
  items: readonly T[],
  n: number,
  random: () => number,
  temperature: number = NEW_RELEASES.temperature,
): T[] {
  const max = Math.max(0, ...items.map((i) => i.score));
  const weights = items.map((i) => (max > 0 ? Math.exp((i.score / max - 1) / temperature) : 1));
  const picked = new Set<number>();
  while (picked.size < Math.min(n, items.length)) {
    let total = 0;
    for (let i = 0; i < items.length; i++) if (!picked.has(i)) total += weights[i];
    let target = random() * total;
    let choice = -1;
    for (let i = 0; i < items.length; i++) {
      if (picked.has(i)) continue;
      choice = i;
      target -= weights[i];
      if (target < 0) break;
    }
    picked.add(choice);
  }
  return items.filter((_, i) => picked.has(i));
}

/**
 * The row: sample `size` films from the best `pool` candidates not shown in the recent Batches.
 * If there aren't enough, the best recently shown candidates fill the row, so it is never short
 * while enough candidates exist. Ordered by score, best first.
 */
export function pickNewReleases(
  ranked: readonly Candidate[],
  recentlyShown: ReadonlySet<number>,
  random: () => number,
  { size = NEW_RELEASES.size, pool = NEW_RELEASES.pool } = {},
): Candidate[] {
  const fresh = ranked.filter((c) => !recentlyShown.has(c.tmdbId)).slice(0, pool);
  const picked = sampleWeighted(fresh, size, random);
  const fill = ranked.filter((c) => recentlyShown.has(c.tmdbId)).slice(0, size - picked.length);
  return [...picked, ...fill].sort((a, b) => b.score - a.score || a.tmdbId - b.tmdbId);
}
