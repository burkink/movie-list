// Pure helpers for the 03 Stats charts.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** A clean axis for counts: 0 up to a round top, in at most `maxTicks` + 1 ticks. */
export function niceScale(max: number, maxTicks = 4): { top: number; ticks: number[] } {
  if (max <= 0) return { top: 1, ticks: [0, 1] };
  let step = 1;
  for (const base of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]) {
    step = base;
    if (Math.ceil(max / base) <= maxTicks) break;
  }
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  return { top, ticks };
}

/** "2026-08" → "Aug" (short) or "August 2026" (long). */
export function monthName(month: string, style: "short" | "long" = "short"): string {
  const [y, m] = month.split("-").map(Number);
  return style === "short" ? MONTHS[m - 1] : `${MONTHS_LONG[m - 1]} ${y}`;
}

/** The x-axis marks: quarter starts get the month name, January and the first month also the year. */
export function monthTick(month: string, index: number): { label: string; year: string | null } | null {
  const m = Number(month.slice(5, 7));
  if (index !== 0 && (m - 1) % 3 !== 0) return null;
  return { label: monthName(month), year: index === 0 || m === 1 ? month.slice(0, 4) : null };
}

/** Liked share as a whole percentage. */
export function likedShare(films: number, liked: number): number {
  return films === 0 ? 0 : Math.round((liked / films) * 100);
}

export function filmsLabel(n: number): string {
  return `${n.toLocaleString("en-GB")} ${n === 1 ? "film" : "films"}`;
}
