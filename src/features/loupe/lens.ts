/**
 * The maths behind the chart magnifier. Pure → unit-tested.
 */
import type { ChartModel } from '../analysis/model';

/** Years shown either side of the lens centre (5 years across the glass). */
export const HALF_SPAN = 2.5;

/**
 * Lens distortion on [-1, 1]: spreads the middle, squeezes the rim, keeps the
 * ends fixed. `k` = 0 is a flat window.
 */
export function fisheye(u: number, k = 0.8): number {
  return ((k + 1) * u) / (k * Math.abs(u) + 1);
}

export function decimalYear(ms: number): number {
  const y = new Date(ms).getUTCFullYear();
  const a = Date.UTC(y, 0, 1);
  return y + (ms - a) / (Date.UTC(y + 1, 0, 1) - a);
}

/** Value of a piecewise-linear line at `ms`; null outside its range. */
export function lineAt(line: [number, number][], ms: number): number | null {
  if (!line.length || ms < line[0][0] || ms > line[line.length - 1][0]) return null;
  for (let i = 1; i < line.length; i++) {
    const [x1, y1] = line[i];
    if (ms <= x1) {
      const [x0, y0] = line[i - 1];
      return y0 + ((ms - x0) / (x1 - x0 || 1)) * (y1 - y0);
    }
  }
  return line[line.length - 1][1];
}

export interface YearReadout {
  year: number;
  /** Yearly value in chart units; null when the year has no data. */
  mean: number | null;
  /** Distance from the fitted trend line; null outside the analysis period. */
  offTrend: number | null;
  /** Smallest and largest month of the year. */
  range: [number, number] | null;
}

export function readYear(model: ChartModel, year: number): YearReadout {
  const inYear = (p: [number, unknown]) => new Date(p[0]).getUTCFullYear() === year;
  const annual = model.annual.find(inYear);
  const mean = annual?.[1] ?? null;
  const fit = annual ? lineAt(model.trend, annual[0]) : null;
  const months = model.monthly.filter(inYear).flatMap((p) => (p[1] === null ? [] : [p[1]]));
  return {
    year,
    mean,
    offTrend: mean === null || fit === null ? null : mean - fit,
    range: months.length ? [Math.min(...months), Math.max(...months)] : null,
  };
}
