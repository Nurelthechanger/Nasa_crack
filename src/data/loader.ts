/**
 * Data loading strategy (DECISIONS D0.1/D0.2):
 *   bundled (exact preset) → IndexedDB cache → live POWER → bundled fallback (same grid cell).
 * The provenance of every dataset is returned so the UI can label it honestly.
 *
 * `end` in a request is the newest year worth having, not a condition: a copy
 * that stops earlier is used with the years it has, and the dataset's own `end`
 * says which year that is.
 */
import { cacheGet, cacheSet, normalizeUrlKey } from './cache';
import { fetchPointLive, fetchRegionalLive, pointUrl, regionalUrl, trimPoint, trimRegional } from './power';
import type { BBox, Loaded, PointDataset, PointRequest, RegionalDataset, RegionalRequest } from './types';

export interface ManifestPoint {
  id: string;
  lat: number;
  lon: number;
  file: string;
  start: number;
  end: number;
  params: string[];
}

export interface ManifestRegion {
  id: string;
  param: string;
  bbox: BBox;
  file: string;
  start: number;
  end: number;
}

export interface ManifestImage {
  id: string;
  file: string;
  date: string;
  layer: string;
  bbox: BBox;
}

export interface Manifest {
  generatedAt: string;
  apiVersion: string;
  points: ManifestPoint[];
  regions: ManifestRegion[];
  images: ManifestImage[];
}

const baseUrl = (): string => {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return env?.BASE_URL ?? '/';
};

export function dataUrl(file: string): string {
  return `${baseUrl()}data/${file}`;
}

let manifestPromise: Promise<Manifest | null> | null = null;

export function loadManifest(): Promise<Manifest | null> {
  manifestPromise ??= fetch(dataUrl('manifest.json'))
    .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
    .catch(() => null)
    .then((m) => {
      if (!m) manifestPromise = null; // a lost connection must not hide the bundled data for the whole visit
      return m;
    });
  return manifestPromise;
}

async function fetchBundled<T>(file: string): Promise<T> {
  const r = await fetch(dataUrl(file));
  if (!r.ok) throw new Error(`Bundled file missing: ${file}`);
  return (await r.json()) as T;
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

function coversPoint(p: ManifestPoint, req: PointRequest, tolLat: number, tolLon: number): boolean {
  return near(p.lat, req.lat, tolLat) && near(p.lon, req.lon, tolLon) && p.start <= req.start && req.params.every((c) => p.params.includes(c));
}

/** Trim a dataset to the requested parameters and to the requested years it has. */
function subsetPoint(d: PointDataset, req: PointRequest): PointDataset {
  const end = Math.min(req.end, d.end);
  const off = (req.start - d.start) * 12;
  const len = (end - req.start + 1) * 12;
  const params: PointDataset['params'] = {};
  for (const c of req.params) params[c] = (d.params[c] ?? []).slice(off, off + len);
  return { ...d, start: req.start, end, params };
}

const DAY = 86_400_000;

/**
 * How long an answer kept in this browser is good for. Without the newest year
 * it is asked for again after a week (NASA may have finished the year by then);
 * a complete one after half a year (old months are revised now and then).
 */
export function isFresh(d: { end: number; fetchedAt: string }, wantedEnd: number, now = Date.now()): boolean {
  return now - Date.parse(d.fetchedAt) < (d.end >= wantedEnd ? 180 : 7) * DAY;
}

export function isOfflineError(err: unknown): boolean {
  return err instanceof TypeError || (typeof navigator !== 'undefined' && navigator.onLine === false);
}

const reasonOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function loadPoint(req: PointRequest, opts: { signal?: AbortSignal; preferLive?: boolean } = {}): Promise<Loaded<PointDataset>> {
  const manifest = await loadManifest();
  // 1. exact bundled preset (offline-proof demo)
  const exact = manifest?.points.find((p) => coversPoint(p, req, 0.005, 0.005));
  if (exact && !opts.preferLive) {
    return { data: subsetPoint(await fetchBundled<PointDataset>(exact.file), req), provenance: 'bundled' };
  }
  // 2. cache (an empty answer saved by an earlier version counts as nothing)
  const key = normalizeUrlKey(pointUrl(req));
  const saved = await cacheGet<PointDataset>(key);
  const cached = saved && trimPoint(saved);
  if (cached && !opts.preferLive && isFresh(cached, req.end)) return { data: cached, provenance: 'cached' };
  // 3. live
  try {
    const data = await fetchPointLive(req, opts.signal);
    await cacheSet(key, data);
    return { data, provenance: 'live' };
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    // 4. what we already have: this place from the cache, else a bundled point in the same MERRA-2 grid cell (0.5° × 0.625°)
    if (cached) return { data: cached, provenance: 'cached', fallbackReason: reasonOf(err) };
    const fb = manifest?.points.find((p) => coversPoint(p, req, 0.25, 0.3125));
    if (fb) return { data: subsetPoint(await fetchBundled<PointDataset>(fb.file), req), provenance: 'bundled', fallbackReason: reasonOf(err) };
    throw err;
  }
}

function sameBBox(a: BBox, b: BBox, tol = 0.01): boolean {
  return near(a.latMin, b.latMin, tol) && near(a.latMax, b.latMax, tol) && near(a.lonMin, b.lonMin, tol) && near(a.lonMax, b.lonMax, tol);
}

export async function loadRegional(req: RegionalRequest, opts: { signal?: AbortSignal } = {}): Promise<Loaded<RegionalDataset>> {
  const manifest = await loadManifest();
  const bundled = manifest?.regions.find((r) => r.param === req.param && sameBBox(r.bbox, req.bbox) && r.start <= req.start);
  if (bundled) return { data: await fetchBundled<RegionalDataset>(bundled.file), provenance: 'bundled' };
  const key = normalizeUrlKey(regionalUrl(req));
  const saved = await cacheGet<RegionalDataset>(key);
  const cached = saved && trimRegional(saved);
  if (cached && isFresh(cached, req.end)) return { data: cached, provenance: 'cached' };
  try {
    const data = await fetchRegionalLive(req, opts.signal);
    await cacheSet(key, data);
    return { data, provenance: 'live' };
  } catch (err) {
    if (opts.signal?.aborted || !cached) throw err;
    return { data: cached, provenance: 'cached', fallbackReason: reasonOf(err) };
  }
}
