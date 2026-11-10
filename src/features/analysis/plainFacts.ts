/**
 * Plain-language facts about a yearly series: decade averages, record years,
 * and how many of the most extreme years fall in the recent past compared with
 * what chance alone would give. Descriptive only (no test) — pure, unit-tested.
 */

export interface YearValue {
  year: number;
  value: number;
}

export interface DecadeMean {
  /** First and last year with data in the block (blocks are 1981–1990, 1991–2000, …). */
  from: number;
  to: number;
  /** Years with data in the block (10 for a complete decade). */
  years: number;
  mean: number;
}

/** Calendar decades aligned like climate normals (…1–…0). */
export function decadeMeans(annual: YearValue[]): DecadeMean[] {
  const blocks = new Map<number, YearValue[]>();
  for (const a of annual) {
    if (!Number.isFinite(a.value)) continue;
    const k = Math.floor((a.year - 1) / 10);
    const list = blocks.get(k) ?? [];
    list.push(a);
    blocks.set(k, list);
  }
  return [...blocks.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, list]) => ({
      from: Math.min(...list.map((a) => a.year)),
      to: Math.max(...list.map((a) => a.year)),
      years: list.length,
      mean: list.reduce((s, a) => s + a.value, 0) / list.length,
    }));
}

export interface Extremes {
  max: YearValue;
  min: YearValue;
}

/** Highest and lowest yearly value (latest year wins a tie). */
export function extremes(annual: YearValue[]): Extremes | null {
  const ok = annual.filter((a) => Number.isFinite(a.value));
  if (ok.length < 2) return null;
  let max = ok[0];
  let min = ok[0];
  for (const a of ok) {
    if (a.value >= max.value) max = a;
    if (a.value <= min.value) min = a;
  }
  return max.value === min.value ? null : { max, min };
}

export interface RecentRecords {
  /** 'high' → counts the highest years, 'low' → the lowest. */
  side: 'high' | 'low';
  /** How many extreme years were ranked (e.g. the 10 highest). */
  top: number;
  /** Length of the recent window in years (e.g. the last 10 years). */
  recent: number;
  /** Extreme years that fall inside the recent window. */
  inRecent: number;
  /** Expected count if every year were equally likely to be extreme: top × recent / n. */
  expected: number;
}

/**
 * "k of the N highest yearly values came in the last R years (chance: N·R/n)".
 * The side follows the trend direction. Returns null for short records or
 * when ties at the cut-off make the ranking ambiguous (e.g. many snow-free years).
 */
export function recentRecords(annual: YearValue[], direction: 1 | -1): RecentRecords | null {
  const ok = annual.filter((a) => Number.isFinite(a.value));
  const n = ok.length;
  if (n < 12) return null;
  const top = Math.min(10, Math.floor(n / 4));
  const recent = Math.min(10, Math.floor(n / 3));
  const sorted = [...ok].sort((a, b) => direction * (b.value - a.value));
  if (sorted[top - 1].value === sorted[top].value) return null;
  const lastYear = Math.max(...ok.map((a) => a.year));
  const inRecent = sorted.slice(0, top).filter((a) => a.year > lastYear - recent).length;
  return { side: direction > 0 ? 'high' : 'low', top, recent, inRecent, expected: (top * recent) / n };
}

/** Decimals that resolve the differences between decade means (and no more). */
export function decadeDecimals(means: number[]): number {
  const range = Math.max(...means) - Math.min(...means);
  if (!(range > 0)) return 1;
  return Math.max(0, Math.min(3, Math.ceil(-Math.log10(range / 3))));
}

/** Clean axis ends that contain all values, with a little room on both sides. */
export function niceExtent(values: number[]): [number, number] {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || Math.abs(hi) || 1;
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? 10 * mag;
  let a = Math.floor((lo - span * 0.08) / step) * step;
  let b = Math.ceil((hi + span * 0.08) / step) * step;
  // do not invent a negative axis for a quantity that cannot be negative
  if (lo >= 0 && a < 0) a = 0;
  if (a === b) b = a + step;
  return [Number(a.toPrecision(12)), Number(b.toPrecision(12))];
}
