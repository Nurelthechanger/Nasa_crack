/**
 * Sharp imagery for close zoom: NASA HLS (Harmonized Landsat Sentinel-2, 30 m)
 * daily layers on GIBS. Single days contain clouds and swath gaps, so for the
 * area in view we probe recent dates with tiny 64 × 64 WMS images and pick
 * the clearest ones. Pure helpers here are unit-tested; the probing loop
 * lives in `pickSharpImagery`.
 */
import { GIBS_WMTS } from '../../data/gibs';
import { fetchRaster, type Raster } from '../../lib/raster';

export type HlsSensor = 'S30' | 'L30';

export const HLS_LAYERS: Record<HlsSensor, string> = {
  S30: 'HLS_S30_Nadir_BRDF_Adjusted_Reflectance', // Sentinel-2 A/B/C
  L30: 'HLS_L30_Nadir_BRDF_Adjusted_Reflectance', // Landsat 8/9
};

export const HLS_TMS = 'GoogleMapsCompatible_Level12';
export const HLS_MAX_ZOOM = 12;
/** Zoom from which the sharp layer fades in over Blue Marble. */
export const SHARP_MIN_ZOOM = 7.5;
/** How far back to look for a clear image (HLS reaches GIBS ~4–6 days after the overpass). */
export const SEARCH_DAYS = 30;

export interface Candidate {
  sensor: HlsSensor;
  /** YYYY-MM-DD */
  date: string;
}

export interface ProbeScore {
  /** Share of the probe with data (0–1). */
  coverage: number;
  /** Share of the covered pixels that look like cloud (bright and grey). */
  cloud: number;
  /** coverage × (1 − cloud) */
  score: number;
}

export interface Pick extends Candidate, ProbeScore {}

/** Mercator bbox (EPSG:3857 metres) of a lon/lat box. */
export function toMercator(lon: number, lat: number): [number, number] {
  const R = 6378137;
  const x = (lon * Math.PI * R) / 180;
  const y = R * Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));
  return [x, y];
}

export interface LonLatBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Recent dates (newest first), both sensors, starting `latencyDays` ago. */
export function candidates(today: Date, days = SEARCH_DAYS, latencyDays = 2): Candidate[] {
  const out: Candidate[] = [];
  for (let d = latencyDays; d < latencyDays + days; d++) {
    const date = new Date(today.getTime() - d * 86400000).toISOString().slice(0, 10);
    out.push({ sensor: 'S30', date }, { sensor: 'L30', date });
  }
  return out;
}

/**
 * Cloud-ish pixel: bright and nearly grey. Snow is classified as cloud too —
 * that is acceptable: we only rank dates, and a snow-free view is also clearer.
 */
export function isCloudy(r: number, g: number, b: number): boolean {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  return mn >= 170 && mx - mn <= 35;
}

export function scoreProbe(img: Raster): ProbeScore {
  const n = img.width * img.height;
  let covered = 0;
  let cloudy = 0;
  for (let k = 0; k < n; k++) {
    if (img.data[k * 4 + 3] === 0) continue;
    covered++;
    if (isCloudy(img.data[k * 4], img.data[k * 4 + 1], img.data[k * 4 + 2])) cloudy++;
  }
  const coverage = n ? covered / n : 0;
  const cloud = covered ? cloudy / covered : 1;
  return { coverage, cloud, score: coverage * (1 - cloud) };
}

/** A probe this good ends the search early. */
export const isExcellent = (s: ProbeScore) => s.coverage >= 0.9 && s.cloud <= 0.03;
/** Below this the imagery is not worth showing. */
export const MIN_SCORE = 0.35;

/**
 * Up to two layers to stack: the best probe on top and, when it does not
 * cover the whole view, the best other probe underneath to fill gaps.
 * Ties go to the newer image.
 */
export function choose(results: Pick[]): Pick[] {
  const ok = results.filter((r) => r.score >= MIN_SCORE).sort((a, b) => b.score - a.score || b.date.localeCompare(a.date));
  if (!ok.length) return [];
  const best = ok[0];
  if (best.coverage >= 0.98) return [best];
  const second = ok.find((r) => r !== best);
  return second ? [best, second] : [best];
}

export function tileUrl(c: Candidate): string {
  return `${GIBS_WMTS}/${HLS_LAYERS[c.sensor]}/default/${c.date}/${HLS_TMS}/{z}/{y}/{x}.png`;
}

export function probeUrl(c: Candidate, box: LonLatBox, size = 64): string {
  const [x0, y0] = toMercator(box.west, box.south);
  const [x1, y1] = toMercator(box.east, box.north);
  const q = new URLSearchParams({
    SERVICE: 'WMS',
    REQUEST: 'GetMap',
    VERSION: '1.3.0',
    LAYERS: HLS_LAYERS[c.sensor],
    STYLES: '',
    CRS: 'EPSG:3857',
    BBOX: [x0, y0, x1, y1].map((v) => v.toFixed(0)).join(','),
    WIDTH: String(size),
    HEIGHT: String(size),
    FORMAT: 'image/png',
    TRANSPARENT: 'TRUE',
    TIME: c.date,
  });
  return `https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?${q}`;
}

/** Largest probe box (degrees): wider views are judged on their central part. */
export const PROBE_MAX_SPAN = 1.2;

/** Clamp the view to at most `maxSpan` degrees around its centre (probes need a bounded box). */
export function probeBox(view: LonLatBox, maxSpan = PROBE_MAX_SPAN): LonLatBox {
  const cx = (view.west + view.east) / 2;
  const cy = (view.south + view.north) / 2;
  const hw = Math.min(maxSpan, view.east - view.west) / 2;
  const hh = Math.min(maxSpan, view.north - view.south) / 2;
  return { west: cx - hw, east: cx + hw, south: Math.max(-85, cy - hh), north: Math.min(85, cy + hh) };
}

/**
 * Probe recent HLS dates for the box (newest first, a few at a time) and
 * return the layers to show. Stops early on an excellent image; throws when
 * GIBS cannot be reached at all.
 */
export async function pickSharpImagery(box: LonLatBox, opts: { signal?: AbortSignal; today?: Date; maxProbes?: number; batch?: number } = {}): Promise<Pick[]> {
  const list = candidates(opts.today ?? new Date()).slice(0, opts.maxProbes ?? 2 * SEARCH_DAYS);
  const batch = opts.batch ?? 6;
  const results: Pick[] = [];
  let failed = 0;
  for (let i = 0; i < list.length; i += batch) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const part = await Promise.all(
      list.slice(i, i + batch).map(async (c) => {
        try {
          const img = await fetchRaster(probeUrl(c, box), { signal: opts.signal, retries: 1, silenceMs: 10_000 });
          return { ...c, ...scoreProbe(img) };
        } catch (e) {
          if (opts.signal?.aborted) throw e;
          failed++;
          return null;
        }
      }),
    );
    for (const p of part) if (p) results.push(p);
    // every request so far failed: GIBS is unreachable (offline?), not "no clear image"
    if (failed === Math.min(list.length, i + batch) && failed >= 2 * batch) throw new Error('GIBS unreachable');
    const chosen = choose(results);
    if (chosen.length && isExcellent(chosen[0]) && (chosen[0].coverage >= 0.98 || chosen.length > 1)) return chosen;
  }
  return choose(results);
}
