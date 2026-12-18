import { describe, expect, it } from "vitest";

import { type Candidate, pickNewReleases, rankCandidates, sampleWeighted, seededRandom } from "./new-releases";

const rec = (id: number, year: number | null, vote: number | null = 7) => ({
  id,
  title: `Film ${id}`,
  release_date: year ? `${year}-05-01` : "",
  vote_average: vote,
});

const candidates = (n: number): Candidate[] =>
  Array.from({ length: n }, (_, i) => ({ tmdbId: i + 1, seedHits: 1, voteAverage: 8 - i * 0.1, score: 8 - i * 0.1 }));

describe("rankCandidates", () => {
  it("keeps 2024+ films that aren't excluded, ranked by seed_hits × vote_average", () => {
    const ranked = rankCandidates(
      [
        [rec(1, 2024, 6), rec(2, 2025, 8), rec(3, 2019, 9), rec(4, 2026, 7)],
        [rec(1, 2024, 6), rec(5, null, 9), rec(4, 2026, 7)],
        [rec(1, 2024, 6), rec(6, 2025, 7.5)],
      ],
      new Set([6]),
    );
    expect(ranked).toEqual([
      { tmdbId: 1, seedHits: 3, voteAverage: 6, score: 18 },
      { tmdbId: 4, seedHits: 2, voteAverage: 7, score: 14 },
      { tmdbId: 2, seedHits: 1, voteAverage: 8, score: 8 },
    ]);
  });

  it("counts a seed once per film, and treats a missing vote as 0", () => {
    expect(rankCandidates([[rec(1, 2025), rec(1, 2025)], [rec(2, 2025, null)]], new Set())).toEqual([
      { tmdbId: 1, seedHits: 1, voteAverage: 7, score: 7 },
      { tmdbId: 2, seedHits: 1, voteAverage: 0, score: 0 },
    ]);
  });

  it("breaks ties by seed hits, then by TMDB ID", () => {
    const ranked = rankCandidates([[rec(9, 2025, 4), rec(3, 2025, 8)], [rec(9, 2025, 4)], [rec(7, 2025, 8)]], new Set());
    expect(ranked.map((c) => c.tmdbId)).toEqual([9, 3, 7]);
  });
});

describe("sampleWeighted", () => {
  it("draws without replacement, the same way for the same seed", () => {
    const items = candidates(40);
    const a = sampleWeighted(items, 12, seededRandom(42));
    const b = sampleWeighted(items, 12, seededRandom(42));
    expect(a).toEqual(b);
    expect(new Set(a.map((c) => c.tmdbId)).size).toBe(12);
    expect(sampleWeighted(items, 12, seededRandom(7))).not.toEqual(a);
  });

  it("favours higher scores", () => {
    const items = candidates(40);
    const counts = new Map<number, number>();
    const random = seededRandom(1);
    for (let i = 0; i < 500; i++) {
      for (const c of sampleWeighted(items, 1, random)) counts.set(c.tmdbId, (counts.get(c.tmdbId) ?? 0) + 1);
    }
    expect(counts.get(1) ?? 0).toBeGreaterThan(counts.get(20) ?? 0);
    expect(counts.get(20) ?? 0).toBeGreaterThanOrEqual(counts.get(40) ?? 0);
  });

  it("returns everything when asked for more than there is, and handles zero scores", () => {
    const zeros = [1, 2, 3].map((tmdbId) => ({ tmdbId, score: 0 }));
    expect(sampleWeighted(zeros, 12, seededRandom(3))).toEqual(zeros);
    expect(sampleWeighted([], 12, seededRandom(3))).toEqual([]);
  });
});

describe("pickNewReleases", () => {
  it("samples 12 from the top 40, best score first", () => {
    const picked = pickNewReleases(candidates(60), new Set(), seededRandom(5));
    expect(picked).toHaveLength(12);
    expect(picked.every((c) => c.tmdbId <= 40)).toBe(true);
    expect(picked.map((c) => c.score)).toEqual([...picked.map((c) => c.score)].sort((a, b) => b - a));
  });

  it("avoids recently shown films while there are enough others", () => {
    const shown = new Set(Array.from({ length: 30 }, (_, i) => i + 1));
    const picked = pickNewReleases(candidates(60), shown, seededRandom(5));
    expect(picked).toHaveLength(12);
    expect(picked.some((c) => shown.has(c.tmdbId))).toBe(false);
  });

  it("fills the row with the best recently shown films when there aren't enough others", () => {
    const shown = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const picked = pickNewReleases(candidates(15), shown, seededRandom(5));
    expect(picked.map((c) => c.tmdbId)).toEqual([1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 14, 15]);
  });

  it("shows fewer than 12 only when there are fewer candidates in all", () => {
    expect(pickNewReleases(candidates(7), new Set([1, 2]), seededRandom(5))).toHaveLength(7);
    expect(pickNewReleases([], new Set(), seededRandom(5))).toEqual([]);
  });
});
