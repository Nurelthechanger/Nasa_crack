/**
 * Area-averaged time series for a rectangular region (challenge step 2:
 * "choose a region for the analysis"). NASA POWER's regional endpoint returns
 * one monthly series per grid cell; here they are combined into one series
 * with cos(latitude) weights (cells are equal in degrees, so their area
 * shrinks towards the poles). Pure → unit-tested.
 */
import { REGION_MAX_DEG, REGION_MIN_DEG, clampBBox } from '../../data/power';
import type { BBox, PointDataset, RegionalDataset } from '../../data/types';

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Region sizes offered as one-click choices (degrees per side). */
export const REGION_SIZES = [2, 4, 6, 10] as const;
export const DEFAULT_REGION_SIZE = 4;

/** Box of `latSpan` × `lonSpan` degrees centred on a point, kept inside the globe. */
export function boxAround(lat: number, lon: number, latSpan: number, lonSpan = latSpan): BBox {
  const hl = Math.min(latSpan, REGION_MAX_DEG) / 2;
  const ho = Math.min(lonSpan, REGION_MAX_DEG) / 2;
  const cLat = Math.min(90 - hl, Math.max(-90 + hl, lat));
  const cLon = Math.min(180 - ho, Math.max(-180 + ho, lon));
  return { latMin: r2(cLat - hl), latMax: r2(cLat + hl), lonMin: r2(cLon - ho), lonMax: r2(cLon + ho) };
}

/** Box from two opposite corners (any order), limited to POWER's 10° per side around its centre. */
export function boxFromCorners(a: { lat: number; lon: number }, b: { lat: number; lon: number }): { box: BBox; limited: boolean } {
  const latSpan = Math.abs(a.lat - b.lat);
  const lonSpan = Math.abs(a.lon - b.lon);
  const limited = latSpan > REGION_MAX_DEG || lonSpan > REGION_MAX_DEG;
  return { box: boxAround((a.lat + b.lat) / 2, (a.lon + b.lon) / 2, Math.max(0.1, latSpan), Math.max(0.1, lonSpan)), limited };
}

/** Same size, new centre (the region follows the pin). */
export function recentre(box: BBox, lat: number, lon: number): BBox {
  return boxAround(lat, lon, box.latMax - box.latMin, box.lonMax - box.lonMin);
}

export const boxCentre = (b: BBox) => ({ lat: r2((b.latMin + b.latMax) / 2), lon: r2((b.lonMin + b.lonMax) / 2) });

/** `a` lies inside `b` (with a small tolerance). */
export function contains(b: BBox, a: BBox, tol = 1e-6): boolean {
  return a.latMin >= b.latMin - tol && a.latMax <= b.latMax + tol && a.lonMin >= b.lonMin - tol && a.lonMax <= b.lonMax + tol;
}

/**
 * The bbox to ask POWER for: the user's box grown outward to whole degrees
 * (stable cache keys, every cell of the box included) and to the API minimum
 * of 2° per side.
 */
export function requestBox(box: BBox): BBox {
  const grow = (lo: number, hi: number): [number, number] => {
    let a = Math.floor(lo);
    let b = Math.ceil(hi);
    if (b - a > REGION_MAX_DEG) {
      // a 10° box that is not on whole degrees: keep it exact rather than cut cells off
      return [lo, hi];
    }
    while (b - a < REGION_MIN_DEG) {
      if ((lo + hi) / 2 - a > b - (lo + hi) / 2) b += 1;
      else a -= 1;
    }
    return [a, b];
  };
  const [latMin, latMax] = grow(box.latMin, box.latMax);
  const [lonMin, lonMax] = grow(box.lonMin, box.lonMax);
  return clampBBox({ latMin: Math.max(-90, latMin), latMax: Math.min(90, latMax), lonMin: Math.max(-180, lonMin), lonMax: Math.min(180, lonMax) });
}

export interface RegionMean {
  /** Area-weighted monthly mean, Jan of `start` onward; null where too few cells have data. */
  values: (number | null)[];
  /** Grid cells that entered the average. */
  cells: number;
  /** True when the box is smaller than one grid cell and the nearest cell was used instead. */
  nearestOnly: boolean;
  /** Cell size in degrees (lat × lon). */
  dLat: number;
  dLon: number;
}

/**
 * cos(lat)-weighted mean of the cells whose centres lie inside `box`.
 * A month is reported only if cells holding ≥ half of the total weight have a
 * valid value (so a few missing cells do not shift the average).
 */
export function regionMean(d: RegionalDataset, box: BBox, validRange?: [number, number]): RegionMean {
  const nLon = d.lons.length;
  const months = (d.end - d.start + 1) * 12;
  const dLat = d.lats.length > 1 ? d.lats[1] - d.lats[0] : 0.5;
  const dLon = nLon > 1 ? d.lons[1] - d.lons[0] : 0.625;
  let picked: { series: (number | null)[]; w: number }[] = [];
  let nearest: { series: (number | null)[]; w: number; dist: number } | null = null;
  const c = boxCentre(box);
  for (let i = 0; i < d.lats.length; i++) {
    for (let j = 0; j < nLon; j++) {
      const series = d.values[i * nLon + j];
      if (!series) continue;
      const lat = d.lats[i];
      const lon = d.lons[j];
      const w = Math.cos((lat * Math.PI) / 180);
      const dist = Math.hypot(lat - c.lat, (lon - c.lon) * w);
      if (!nearest || dist < nearest.dist) nearest = { series, w, dist };
      if (lat >= box.latMin && lat <= box.latMax && lon >= box.lonMin && lon <= box.lonMax) picked.push({ series, w });
    }
  }
  let nearestOnly = false;
  if (!picked.length && nearest) {
    picked = [nearest];
    nearestOnly = true;
  }
  const total = picked.reduce((s, p) => s + p.w, 0);
  const ok = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v) && (!validRange || (v >= validRange[0] && v <= validRange[1]));
  const values: (number | null)[] = [];
  for (let t = 0; t < months; t++) {
    let sw = 0;
    let swv = 0;
    for (const p of picked) {
      const v = p.series[t];
      if (ok(v)) {
        sw += p.w;
        swv += p.w * v;
      }
    }
    values.push(total > 0 && sw >= total / 2 ? swv / sw : null);
  }
  return { values, cells: picked.length, nearestOnly, dLat, dLon };
}

/** Wrap a regional mean as a one-variable point dataset so the same chart and tests can run on it. */
export function asPointDataset(d: RegionalDataset, mean: RegionMean, box: BBox): PointDataset {
  const c = boxCentre(box);
  return {
    kind: 'point',
    v: 1,
    lat: c.lat,
    lon: c.lon,
    elevation: null,
    start: d.start,
    end: d.end,
    params: { [d.param]: mean.values },
    units: { [d.param]: d.units },
    sources: d.sources,
    apiVersion: d.apiVersion,
    fetchedAt: d.fetchedAt,
    url: d.url,
  };
}

/** "40.87–44.87° N, 72.59–76.59° E" */
export function boxLabel(b: BBox): string {
  const band = (lo: number, hi: number, pos: string, neg: string) => {
    const f = (x: number) => Math.abs(x).toFixed(2).replace(/\.?0+$/, '');
    if (lo >= 0) return `${f(lo)}–${f(hi)}° ${pos}`;
    if (hi <= 0) return `${f(hi)}–${f(lo)}° ${neg}`;
    return `${f(lo)}° ${neg} – ${f(hi)}° ${pos}`;
  };
  return `${band(b.latMin, b.latMax, 'N', 'S')}, ${band(b.lonMin, b.lonMax, 'E', 'W')}`;
}

/** Corners as a closed-ring polygon ([lon, lat]) for drawing on the map. */
export function boxRing(b: BBox): [number, number][] {
  return [
    [b.lonMin, b.latMin],
    [b.lonMax, b.latMin],
    [b.lonMax, b.latMax],
    [b.lonMin, b.latMax],
  ];
}
