// 03 Stats charts (spec §6.3), rendered on the server as plain HTML and CSS: no chart library and
// no client JavaScript. Every bar counts Watched films; the part at its baseline, in the stronger
// shade, is the Liked ones. Hover shows the numbers, each list reads out to screen readers, and "Show the
// numbers" opens a table for everyone else.
import type { ReactNode } from "react";

import { filmsLabel, likedShare, monthName, monthTick, niceScale } from "@/lib/stats-format";
import { type MonthCount, type Stats, type StatsBar, TOP_DIRECTORS } from "@/lib/stats-query";

const GAP = "2px"; // the surface gap between the Liked and not-Liked parts of a bar

/** The smallest a bar may draw: 2px per part, plus the gap when it has both. */
function minSize(films: number, liked: number): string {
  return liked > 0 && liked < films ? "6px" : "2px";
}

export function StatsLegend() {
  return (
    <ul aria-label="Legend" className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <li className="flex items-center gap-2">
        <span aria-hidden className="size-3 rounded-[3px] bg-viz-liked" />
        Liked
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden className="size-3 rounded-[3px] bg-viz-rest" />
        Watched, not liked
      </li>
    </ul>
  );
}

function ChartFigure({
  title,
  note,
  table,
  children,
}: {
  title: string;
  note?: ReactNode;
  table: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className="min-w-0">
      <figcaption>
        <h2 className="font-serif text-2xl text-foreground sm:text-3xl">{title}</h2>
        {note ? <p className="mt-1 max-w-xl text-sm">{note}</p> : null}
      </figcaption>
      <div className="mt-6">{children}</div>
      <details className="mt-5 text-sm">
        <summary className="w-fit cursor-pointer select-none hover:text-foreground">Show the numbers</summary>
        {table}
      </details>
    </figure>
  );
}

/** The hover card: the value leads, the context follows. */
function Tip({ films, liked, context, className }: { films: number; liked: number; context?: string; className: string }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute z-10 rounded-md border border-rule bg-background px-2.5 py-1.5 text-xs leading-snug whitespace-nowrap text-muted opacity-0 shadow-sm transition-opacity group-hover:opacity-100 ${className}`}
    >
      <strong className="font-semibold text-foreground">{filmsLabel(films)}</strong>
      {films > 0 ? ` · ${liked} liked (${likedShare(films, liked)}%)` : null}
      {context ? <span className="block">{context}</span> : null}
    </span>
  );
}

function NumbersTable({ head, rows }: { head: string; rows: StatsBar[] }) {
  return (
    <table className="mt-3 w-full max-w-md text-left tabular-nums">
      <thead>
        <tr>
          <th scope="col" className="py-1.5 font-normal">
            {head}
          </th>
          <th scope="col" className="py-1.5 text-right font-normal">
            Films
          </th>
          <th scope="col" className="py-1.5 text-right font-normal">
            Liked
          </th>
          <th scope="col" className="py-1.5 text-right font-normal">
            Liked share
          </th>
        </tr>
      </thead>
      <tbody className="text-foreground">
        {rows.map((r) => (
          <tr key={r.label} className="border-t border-rule">
            <th scope="row" className="py-1.5 pr-3 font-normal">
              {r.label}
            </th>
            <td className="py-1.5 text-right">{r.films}</td>
            <td className="py-1.5 text-right">{r.liked}</td>
            <td className="py-1.5 text-right">{likedShare(r.films, r.liked)}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Empty() {
  return <p className="text-sm">Nothing to show yet.</p>;
}

/** Films watched per month: columns with the Liked part at the bottom. */
export function MonthChart({ months, total, earlier }: { months: MonthCount[]; total: number; earlier: number }) {
  const dated = months.reduce((sum, m) => sum + m.films, 0);
  const note = (
    <>
      Dated history starts in April 2025, so {dated} of {total} films have a watch date
      {earlier > 0 ? `; ${earlier} earlier ${earlier === 1 ? "date is" : "dates are"} left out` : ""}.
    </>
  );
  const table = (
    <NumbersTable
      head="Month"
      rows={months.map((m) => ({ label: monthName(m.month, "long"), films: m.films, liked: m.liked }))}
    />
  );
  if (months.length === 0) {
    return (
      <ChartFigure title="Films watched per month" note={note} table={table}>
        <Empty />
      </ChartFigure>
    );
  }

  const max = Math.max(...months.map((m) => m.films));
  const { top, ticks } = niceScale(max);
  const peak = months.findLastIndex((m) => m.films === max);
  const columns = { gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))`, columnGap: GAP };

  return (
    <ChartFigure title="Films watched per month" note={note} table={table}>
      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)]">
        <div aria-hidden className="relative h-44 text-[11px] text-muted tabular-nums">
          {ticks.map((t) => (
            <span key={t} className="absolute right-2 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>

        <div className="relative h-44">
          {ticks.map((t) => (
            <span
              key={t}
              aria-hidden
              className="absolute inset-x-0 h-px bg-rule"
              style={{ bottom: `${(t / top) * 100}%` }}
            />
          ))}
          <ol className="absolute inset-0 grid" style={columns}>
            {months.map((m, i) => {
              const rest = m.films - m.liked;
              return (
                <li key={m.month} className="group relative flex h-full flex-col items-center justify-end">
                  <span className="sr-only">
                    {monthName(m.month, "long")}: {filmsLabel(m.films)}, {m.liked} liked
                  </span>
                  {i === peak ? (
                    <span aria-hidden className="mb-1 text-xs text-foreground tabular-nums">
                      {m.films}
                    </span>
                  ) : null}
                  {m.films > 0 ? (
                    <span
                      aria-hidden
                      className="flex w-full max-w-6 shrink-0 flex-col transition-[filter] group-hover:brightness-110"
                      style={{ height: `max(${minSize(m.films, m.liked)}, ${(m.films / top) * 100}%)` }}
                    >
                      {rest > 0 ? (
                        <span className="min-h-[2px] rounded-t-[4px] bg-viz-rest" style={{ flex: `${rest} 1 0` }} />
                      ) : null}
                      {rest > 0 && m.liked > 0 ? <span className="shrink-0" style={{ height: GAP }} /> : null}
                      {m.liked > 0 ? (
                        <span
                          className={`min-h-[2px] bg-viz-liked ${rest === 0 ? "rounded-t-[4px]" : ""}`}
                          style={{ flex: `${m.liked} 1 0` }}
                        />
                      ) : null}
                    </span>
                  ) : null}
                  <Tip
                    films={m.films}
                    liked={m.liked}
                    context={monthName(m.month, "long")}
                    // Open towards the middle so the card never spills off a narrow screen.
                    className={`top-0 ${i < months.length / 2 ? "left-0" : "right-0"}`}
                  />
                </li>
              );
            })}
          </ol>
        </div>

        <div />
        <div aria-hidden className="grid pt-2 text-[11px] leading-tight text-muted" style={columns}>
          {months.map((m, i) => {
            const tick = monthTick(m.month, i);
            return (
              <span key={m.month} className="whitespace-nowrap">
                {tick ? (
                  <>
                    {tick.label}
                    {tick.year ? <span className="block">{tick.year}</span> : null}
                  </>
                ) : null}
              </span>
            );
          })}
        </div>
      </div>
    </ChartFigure>
  );
}

/** Ranked (or ordered) horizontal bars with the Liked part at the left, the count at the end. */
export function BarChart({ title, note, head, rows }: { title: string; note?: ReactNode; head: string; rows: StatsBar[] }) {
  const table = <NumbersTable head={head} rows={rows} />;
  const max = Math.max(1, ...rows.map((r) => r.films));

  return (
    <ChartFigure title={title} note={note} table={table}>
      {rows.length === 0 ? (
        <Empty />
      ) : (
        <ol className="space-y-1.5">
          {rows.map((r) => {
            const rest = r.films - r.liked;
            return (
              <li
                key={r.label}
                className="group grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
              >
                <span className="text-sm leading-tight text-foreground">
                  {r.label}
                  <span className="sr-only">
                    : {filmsLabel(r.films)}, {r.liked} liked
                  </span>
                </span>
                <span aria-hidden className="relative flex h-6 items-center">
                  <span
                    className="flex h-3.5 transition-[filter] group-hover:brightness-110"
                    // Tiny bars grow to a few pixels so both parts stay visible; the count beside
                    // the bar keeps the exact number.
                    style={{ width: `max(${minSize(r.films, r.liked)}, calc((100% - 2.75rem) * ${r.films / max}))` }}
                  >
                    {r.liked > 0 ? (
                      <span
                        className={`min-w-[2px] bg-viz-liked ${rest === 0 ? "rounded-r-[4px]" : ""}`}
                        style={{ flex: `${r.liked} 1 0` }}
                      />
                    ) : null}
                    {r.liked > 0 && rest > 0 ? <span className="shrink-0" style={{ width: GAP }} /> : null}
                    {rest > 0 ? (
                      <span className="min-w-[2px] rounded-r-[4px] bg-viz-rest" style={{ flex: `${rest} 1 0` }} />
                    ) : null}
                  </span>
                  <span className="ml-2 text-xs text-foreground tabular-nums">{r.films}</span>
                  <Tip films={r.films} liked={r.liked} className="bottom-full left-0 mb-0.5" />
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </ChartFigure>
  );
}

/** The four charts with their legend, as laid out on `/stats`. */
export function StatsBoard({ stats, total }: { stats: Stats; total: number }) {
  return (
    <>
      <p className="max-w-xl text-lg text-muted">
        What I watch, and when. Each bar counts films I&rsquo;ve watched, with the ones I liked at its base.
      </p>
      <div className="mt-5 text-muted">
        <StatsLegend />
      </div>
      <div className="mt-14 space-y-16 text-muted">
        <MonthChart months={stats.months} total={total} earlier={stats.earlier} />
        <div className="grid gap-16 lg:grid-cols-2 lg:gap-x-12">
          <BarChart title="Genre mix" note="A film can have several genres." head="Genre" rows={stats.genres} />
          <div className="space-y-16">
            <BarChart title="Release decades" head="Decade" rows={stats.decades} />
            <BarChart
              title="Top directors"
              note={`The ${TOP_DIRECTORS} I\u2019ve watched most. Co-directors each get the film.`}
              head="Director"
              rows={stats.directors}
            />
          </div>
        </div>
      </div>
    </>
  );
}
