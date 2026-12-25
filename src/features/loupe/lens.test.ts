import { describe, expect, it } from 'vitest';
import { decimalYear, fisheye, lineAt, readYear } from './lens';
import type { ChartModel } from '../analysis/model';

const ms = (y: number, m = 6) => Date.UTC(y, m, 1);

describe('fisheye', () => {
  it('keeps the centre and both ends in place', () => {
    expect(fisheye(0)).toBe(0);
    expect(fisheye(1)).toBeCloseTo(1);
    expect(fisheye(-1)).toBeCloseTo(-1);
  });
  it('magnifies the middle and stays monotonic', () => {
    expect(fisheye(0.1)).toBeGreaterThan(0.1);
    const xs = Array.from({ length: 21 }, (_, i) => fisheye(-1 + i / 10));
    expect(xs.every((v, i) => i === 0 || v > xs[i - 1])).toBe(true);
  });
});

describe('lens readout', () => {
  const model: ChartModel = {
    monthly: [
      [ms(2000, 0), -2],
      [ms(2000, 6), 3],
      [ms(2001, 0), null],
    ],
    ma: [],
    annual: [
      [ms(2000), 0.5],
      [ms(2001), null],
    ],
    trend: [
      [ms(1999), 0],
      [ms(2001), 0.4],
    ],
    bandLow: [],
    bandHigh: [],
    window: [ms(1999), ms(2002)],
    extent: [2000, 2001],
    anomalies: true,
    tone: 'warm',
    verdict: 'significant',
  };

  it('reports the year, its distance from the trend and the month range', () => {
    const r = readYear(model, 2000);
    expect(r.mean).toBe(0.5);
    expect(r.offTrend).toBeCloseTo(0.3, 2);
    expect(r.range).toEqual([-2, 3]);
  });
  it('says nothing it does not know', () => {
    expect(readYear(model, 2001)).toEqual({ year: 2001, mean: null, offTrend: null, range: null });
    expect(lineAt(model.trend, ms(1990))).toBeNull();
  });
  it('converts timestamps to decimal years', () => {
    expect(decimalYear(Date.UTC(2010, 0, 1))).toBe(2010);
    expect(decimalYear(Date.UTC(2010, 6, 2))).toBeCloseTo(2010.5, 2);
  });
});
