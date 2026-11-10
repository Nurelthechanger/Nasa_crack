import { describe, expect, it } from 'vitest';
import { candidates, choose, isCloudy, probeBox, probeUrl, scoreProbe, tileUrl, toMercator, type Pick } from './sharpImagery';

function img(fn: (i: number) => [number, number, number, number]) {
  const n = 64 * 64;
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) data.set(fn(i), i * 4);
  return { data, width: 64, height: 64 };
}
const pick = (date: string, coverage: number, cloud: number): Pick => ({ sensor: 'S30', date, coverage, cloud, score: coverage * (1 - cloud) });

describe('sharp imagery (HLS) selection', () => {
  it('scores coverage and clouds', () => {
    // left half: no data; right half: half cloud (white), half land (brown)
    const s = scoreProbe(img((i) => ((i % 64) < 32 ? [0, 0, 0, 0] : (i % 64) < 48 ? [235, 236, 238, 255] : [140, 120, 90, 255])));
    expect(s.coverage).toBeCloseTo(0.5, 5);
    expect(s.cloud).toBeCloseTo(0.5, 5);
    expect(s.score).toBeCloseTo(0.25, 5);
  });
  it('treats bright grey as cloud but not bright coloured surfaces', () => {
    expect(isCloudy(230, 232, 235)).toBe(true);
    expect(isCloudy(210, 190, 120)).toBe(false); // bright sand
    expect(isCloudy(60, 90, 40)).toBe(false); // vegetation
  });
  it('picks the clearest image, newer on ties, and stacks a gap filler', () => {
    const chosen = choose([pick('2026-11-04', 0.6, 0.0), pick('2026-11-03', 1, 0.6), pick('2026-10-26', 1, 0.02), pick('2026-10-24', 1, 0.02)]);
    expect(chosen[0].date).toBe('2026-10-26');
    expect(chosen).toHaveLength(1); // full coverage → no filler needed
    const gappy = choose([pick('2026-10-30', 0.7, 0), pick('2026-10-21', 0.9, 0.1)]);
    expect(gappy.map((p) => p.date)).toEqual(['2026-10-21', '2026-10-30']);
  });
  it('shows nothing when every recent image is cloudy or empty', () => {
    expect(choose([pick('2026-11-01', 1, 0.9), pick('2026-10-30', 0.1, 0)])).toEqual([]);
  });
  it('builds candidate dates newest first for both sensors', () => {
    const c = candidates(new Date('2026-11-10T12:00:00Z'), 3, 2);
    expect(c.map((x) => `${x.sensor}:${x.date}`)).toEqual(['S30:2026-11-08', 'L30:2026-11-08', 'S30:2026-11-07', 'L30:2026-11-07', 'S30:2026-11-06', 'L30:2026-11-06']);
  });
  it('builds GIBS URLs exactly like the GetCapabilities templates', () => {
    expect(tileUrl({ sensor: 'L30', date: '2026-10-28' })).toBe(
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/HLS_L30_Nadir_BRDF_Adjusted_Reflectance/default/2026-10-28/GoogleMapsCompatible_Level12/{z}/{y}/{x}.png',
    );
    const u = new URL(probeUrl({ sensor: 'S30', date: '2026-10-24' }, { west: 74.45, south: 42.75, east: 74.75, north: 43 }));
    expect(u.searchParams.get('CRS')).toBe('EPSG:3857');
    expect(u.searchParams.get('TIME')).toBe('2026-10-24');
  });
  it('mercator conversion and probe box clamping', () => {
    const [x, y] = toMercator(74.59, 42.87);
    expect(x).toBeCloseTo(74.59 * 111319.4908, 0);
    expect(y).toBeCloseTo(5293000, -4);
    const b = probeBox({ west: 60, east: 90, south: 30, north: 50 }, 1.2);
    expect(b.east - b.west).toBeCloseTo(1.2);
    expect((b.west + b.east) / 2).toBeCloseTo(75);
  });
});
