import { useState } from 'react';
import { useT } from '../content/i18n';
import { changeUnits, fmtSigned } from '../lib/format';
import { toneColor, toneOf, VERDICT_DASH } from '../lib/palette';
import type { Verdict } from '../stats/analyze';

export type YearValue = [year: number, value: number];

const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / (list.length || 1);

/** Least-squares line through the years, as [first, last] value. */
function fitted(years: YearValue[]): [number, number] {
  const mx = mean(years.map((p) => p[0]));
  const my = mean(years.map((p) => p[1]));
  const sxx = years.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const slope = sxx ? years.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / sxx : 0;
  return [my + slope * (years[0][0] - mx), my + slope * (years[years.length - 1][0] - mx)];
}

/** The largest distance from its own mean in several records, so that their bars share one scale. */
export const reachOf = (records: YearValue[][]) => Math.max(...records.map((r) => Math.max(...r.map((p) => Math.abs(p[1] - mean(r.map((q) => q[1])))))));

export interface YearBarsProps {
  years: YearValue[];
  code: string;
  verdict: Verdict;
  label: string;
  height?: number;
  /** Ends of the trend line, in the units of the values. Without it a line is fitted to the years. */
  line?: [number, number];
  /** Shared scale (see `reachOf`). */
  reach?: number;
  /** With units: years under the bars, and the value of a year under the pointer. */
  units?: string;
  decimals?: number;
  /** The text under the bars in another language than the site's. */
  words?: { note: string; year: (year: number, fromUsual: number) => string };
}

/**
 * One bar a year: above usual (the mean of the period) or below it, in the
 * colour of that direction, deeper the farther it is. The line is the trend, in
 * the style of its verdict.
 */
export function YearBars({ years: all, code, verdict, label, height = 48, line, reach: shared, units, decimals = 2, words }: YearBarsProps) {
  const t = useT();
  const [at, setAt] = useState<number | null>(null);
  const years = all.filter((p) => Number.isFinite(p[1]));
  if (years.length < 3) return null;
  const usual = mean(years.map((p) => p[1]));
  const first = years[0][0];
  const n = years[years.length - 1][0] - first + 1;
  const ends = (line ?? fitted(years)).map((v) => v - usual);
  const reach = shared || reachOf([years]) || 1;
  const top = Math.max(0, ...years.map((p) => p[1] - usual), ...ends);
  const low = Math.max(0, ...years.map((p) => usual - p[1]), ...ends.map((v) => -v));
  // bars of records that are compared keep the middle in the middle
  const [up, down] = shared ? [reach, reach] : [top, low];
  const y = (dev: number) => ((up - dev) / (up + down || 1)) * 100;
  const byYear = new Map(years);
  const shown = at === null ? undefined : byYear.get(first + at);
  const detailed = units !== undefined;
  const d = `M${50 / n} ${y(ends[0])}L${100 - 50 / n} ${y(ends[1])}`;
  return (
    <div>
      <div
        role="img"
        aria-label={label}
        className="grow relative"
        style={{ height }}
        onPointerMove={
          detailed
            ? (e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setAt(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))));
              }
            : undefined
        }
        onPointerLeave={detailed ? () => setAt(null) : undefined}
      >
        <div className="absolute inset-0 flex" aria-hidden="true">
          {Array.from({ length: n }, (_, i) => {
            const v = byYear.get(first + i);
            const dev = v === undefined ? 0 : v - usual;
            const deep = 48 + 52 * Math.min(1, Math.abs(dev) / (reach || 1));
            return (
              <span key={i} className={`relative h-full flex-1 rounded-sm ${at === i ? 'bg-surface-3' : ''}`}>
                {v !== undefined && (
                  <span
                    className="year-bar"
                    style={
                      {
                        '--i': i,
                        top: `${y(Math.max(dev, 0))}%`,
                        height: `max(2px, ${Math.abs(y(0) - y(dev))}%)`,
                        transformOrigin: dev >= 0 ? 'bottom' : 'top',
                        background: `color-mix(in oklab, ${toneColor(toneOf(dev, code))} ${deep}%, var(--surface-1))`,
                      } as React.CSSProperties
                    }
                  />
                )}
              </span>
            );
          })}
        </div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <path d={d} stroke="var(--surface-1)" strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <path d={d} stroke="var(--ink-1)" strokeWidth="2.25" strokeLinecap="round" strokeDasharray={VERDICT_DASH[verdict]?.join(' ')} vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      {detailed && (
        <div className="num mt-2 flex justify-between gap-3 text-[13px] text-ink-3" aria-hidden="true">
          <span>{first}</span>
          <span className={shown === undefined ? '' : 'font-semibold text-ink-1'}>
            {shown === undefined ? (words?.note ?? t.chart.barsNote) : (words?.year(first + at!, shown - usual) ?? `${first + at!}: ${fmtSigned(shown - usual, decimals)} ${changeUnits(units)} ${t.chart.from} ${t.chart.usual}`)}
          </span>
          <span>{first + n - 1}</span>
        </div>
      )}
    </div>
  );
}
