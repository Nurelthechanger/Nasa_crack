import { describe, expect, it } from 'vitest';
import { decadeDecimals, decadeMeans, extremes, niceExtent, recentRecords, type YearValue } from './plainFacts';

const series = (from: number, to: number, f: (y: number) => number): YearValue[] => {
  const out: YearValue[] = [];
  for (let y = from; y <= to; y++) out.push({ year: y, value: f(y) });
  return out;
};

describe('decade means', () => {
  it('groups 1981–1990, 1991–2000 … and flags the partial last decade', () => {
    const d = decadeMeans(series(1981, 2025, (y) => y - 1981));
    expect(d.map((x) => [x.from, x.to, x.years])).toEqual([
      [1981, 1990, 10],
      [1991, 2000, 10],
      [2001, 2010, 10],
      [2011, 2020, 10],
      [2021, 2025, 5],
    ]);
    expect(d[0].mean).toBeCloseTo(4.5, 12);
    expect(d[4].mean).toBeCloseTo(42, 12);
  });
  it('skips missing years and starts mid-decade when the period does', () => {
    const s = series(1995, 2004, (y) => (y === 1997 ? NaN : 1));
    const d = decadeMeans(s);
    expect(d.map((x) => [x.from, x.to, x.years])).toEqual([
      [1995, 2000, 5],
      [2001, 2004, 4],
    ]);
  });
});

describe('extremes', () => {
  it('finds the highest and lowest year', () => {
    const e = extremes([
      { year: 2000, value: 3 },
      { year: 2001, value: 9 },
      { year: 2002, value: -1 },
    ]);
    expect(e?.max.year).toBe(2001);
    expect(e?.min.year).toBe(2002);
  });
  it('returns null for a constant series', () => {
    expect(extremes(series(2000, 2010, () => 0))).toBeNull();
  });
});

describe('recent records', () => {
  it('counts the highest years in the last decade against chance', () => {
    // steady rise: the 10 highest years are exactly the last 10 of 45
    const r = recentRecords(series(1981, 2025, (y) => y), 1);
    expect(r).toEqual({ side: 'high', top: 10, recent: 10, inRecent: 10, expected: (10 * 10) / 45 });
  });
  it('uses the lowest years for a falling series', () => {
    const r = recentRecords(series(1981, 2025, (y) => -y), -1);
    expect(r?.side).toBe('low');
    expect(r?.inRecent).toBe(10);
  });
  it('finds none in the recent window when the extremes are all early', () => {
    const r = recentRecords(series(1981, 2025, (y) => (y < 1991 ? 100 + y : y - 3000)), 1);
    expect(r?.inRecent).toBe(0);
  });
  it('refuses short records and ties at the cut-off (e.g. many snow-free years)', () => {
    expect(recentRecords(series(2015, 2025, (y) => y), 1)).toBeNull();
    expect(recentRecords(series(1981, 2025, () => 0), 1)).toBeNull();
  });
});

describe('formatting helpers', () => {
  it('chooses decimals that resolve decade differences', () => {
    expect(decadeDecimals([9.91, 10.32, 10.8, 11.2, 11.55])).toBe(1);
    expect(decadeDecimals([0.512, 0.53, 0.551])).toBe(2);
    expect(decadeDecimals([410, 455, 520])).toBe(0);
    expect(decadeDecimals([5, 5])).toBe(1);
  });
  it('makes clean axis ends around the values', () => {
    const [a, b] = niceExtent([9.91, 11.55]);
    expect(a).toBeLessThanOrEqual(9.91);
    expect(b).toBeGreaterThanOrEqual(11.55);
    expect(a).toBe(9.5);
    expect(b).toBe(12);
    // a non-negative quantity never gets a negative axis
    expect(niceExtent([0.2, 3])[0]).toBe(0);
  });
});
