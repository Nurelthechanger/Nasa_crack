import { describe, expect, it } from 'vitest';
import type { RegionalDataset } from '../../data/types';
import { asPointDataset, boxAround, boxFromCorners, boxLabel, boxRing, contains, recentre, regionMean, requestBox } from './regionSeries';

/** 3 × 2 grid, 1 year; cell value = f(lat, lon, month index). */
function grid(f: (lat: number, lon: number, t: number) => number | null, lats = [40, 50, 60], lons = [70, 80]): RegionalDataset {
  const values: RegionalDataset['values'] = [];
  for (const lat of lats) for (const lon of lons) values.push(Array.from({ length: 12 }, (_, t) => f(lat, lon, t)));
  return { kind: 'regional', v: 1, param: 'T2M', bbox: { latMin: 35, latMax: 65, lonMin: 65, lonMax: 85 }, lats, lons, start: 2000, end: 2000, values, units: 'C', sources: ['MERRA2'], apiVersion: 'v2', fetchedAt: '2026-11-12T00:00:00Z', url: 'https://example.invalid/regional' };
}
const all = { latMin: 35, latMax: 65, lonMin: 65, lonMax: 85 };

describe('region mean', () => {
  it('weights cells by cos(latitude)', () => {
    const d = grid((lat) => lat); // value = latitude
    const m = regionMean(d, all);
    const w = [40, 50, 60].map((l) => Math.cos((l * Math.PI) / 180));
    const expected = (40 * w[0] + 50 * w[1] + 60 * w[2]) / (w[0] + w[1] + w[2]);
    expect(m.cells).toBe(6);
    expect(m.values[0]).toBeCloseTo(expected, 10);
    expect(expected).toBeLessThan(50); // low latitudes count more than a plain mean would give
  });
  it('uses only cells whose centres are inside the box', () => {
    const d = grid((lat, lon) => (lat === 50 && lon === 80 ? 7 : 100));
    const m = regionMean(d, { latMin: 45, latMax: 55, lonMin: 75, lonMax: 85 });
    expect(m.cells).toBe(1);
    expect(m.nearestOnly).toBe(false);
    for (const v of m.values) expect(v).toBeCloseTo(7, 10);
  });
  it('falls back to the nearest cell when the box is smaller than a cell', () => {
    const d = grid((lat, lon) => lat + lon / 1000);
    const m = regionMean(d, { latMin: 48.9, latMax: 49.1, lonMin: 70.9, lonMax: 71.1 });
    expect(m.nearestOnly).toBe(true);
    expect(m.cells).toBe(1);
    expect(m.values[0]).toBeCloseTo(50.07, 10);
  });
  it('drops fill and out-of-range values, and months where most of the area is missing', () => {
    // month 0: one cell invalid → still averaged; month 1: everything but one cell missing → null
    const d = grid((lat, lon, t) => (t === 0 && lat === 40 && lon === 70 ? 999 : t === 1 && !(lat === 60 && lon === 80) ? null : 10));
    const m = regionMean(d, all, [-95, 75]);
    expect(m.values[0]).toBeCloseTo(10, 10);
    expect(m.values[1]).toBeNull();
    expect(m.values[2]).toBeCloseTo(10, 10);
  });
  it('wraps the mean as a one-variable point dataset', () => {
    const d = grid(() => 1);
    const p = asPointDataset(d, regionMean(d, all), all);
    expect(p.params.T2M).toHaveLength(12);
    expect([p.lat, p.lon, p.start, p.end, p.url]).toEqual([50, 75, 2000, 2000, d.url]);
  });
});

describe('region boxes', () => {
  it('centres a box and keeps it on the globe', () => {
    expect(boxAround(42.87, 74.59, 4)).toEqual({ latMin: 40.87, latMax: 44.87, lonMin: 72.59, lonMax: 76.59 });
    expect(boxAround(89, 179, 4)).toEqual({ latMin: 86, latMax: 90, lonMin: 176, lonMax: 180 });
    expect(boxAround(0, 0, 30).latMax).toBe(5); // never more than POWER's 10°
  });
  it('builds a box from two corners in any order and limits it to 10°', () => {
    const { box, limited } = boxFromCorners({ lat: 44, lon: 76 }, { lat: 41, lon: 72 });
    expect(box).toEqual({ latMin: 41, latMax: 44, lonMin: 72, lonMax: 76 });
    expect(limited).toBe(false);
    const big = boxFromCorners({ lat: 30, lon: 60 }, { lat: 50, lon: 65 });
    expect(big.limited).toBe(true);
    expect(big.box).toEqual({ latMin: 35, latMax: 45, lonMin: 60, lonMax: 65 });
  });
  it('moves with the pin without changing size', () => {
    expect(recentre({ latMin: 41, latMax: 44, lonMin: 72, lonMax: 76 }, 10, 20)).toEqual({ latMin: 8.5, latMax: 11.5, lonMin: 18, lonMax: 22 });
  });
  it('asks POWER for whole degrees that cover the box (2°–10° per side)', () => {
    expect(requestBox({ latMin: 40.87, latMax: 44.87, lonMin: 72.59, lonMax: 76.59 })).toEqual({ latMin: 40, latMax: 45, lonMin: 72, lonMax: 77 });
    const tiny = requestBox({ latMin: 42.4, latMax: 42.6, lonMin: 74.4, lonMax: 74.6 });
    expect(tiny.latMax - tiny.latMin).toBe(2);
    expect(contains(tiny, { latMin: 42.4, latMax: 42.6, lonMin: 74.4, lonMax: 74.6 })).toBe(true);
    const ten = requestBox({ latMin: 37.87, latMax: 47.87, lonMin: 69.59, lonMax: 79.59 });
    expect(ten.latMax - ten.latMin).toBeCloseTo(10, 6);
  });
  it('labels boxes in both hemispheres and draws them as a ring', () => {
    expect(boxLabel({ latMin: 40.87, latMax: 44.87, lonMin: 72.59, lonMax: 76.59 })).toBe('40.87–44.87° N, 72.59–76.59° E');
    expect(boxLabel({ latMin: -5, latMax: 5, lonMin: -65, lonMax: -55 })).toBe('5° S – 5° N, 55–65° W');
    expect(boxRing({ latMin: 1, latMax: 2, lonMin: 3, lonMax: 4 })).toEqual([[3, 1], [4, 1], [4, 2], [3, 2]]);
  });
});
