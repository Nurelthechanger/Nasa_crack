/**
 * NASA POWER monthly API client (verified behaviour: docs/DATA_NOTES.md).
 * Works in the browser and in Node (prefetch script).
 */
import { HttpError, RequestQueue, untilSilent, withRetry } from './queue';
import type { BBox, PointDataset, PointRequest, RegionalDataset, RegionalRequest } from './types';

export const POWER_ORIGIN = 'https://power.larc.nasa.gov';
export const MAX_POINT_PARAMS = 25;
export const REGION_MIN_DEG = 2;
export const REGION_MAX_DEG = 10;
export const FIRST_YEAR = 1981;

const queue = new RequestQueue(2);

function powerBase(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const proxy = env?.VITE_POWER_PROXY;
  return (proxy && proxy.trim()) || POWER_ORIGIN;
}

const round = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Last calendar year that is over: the newest year worth asking for. NASA
 * finishes it two or three months later, so the data may end a year earlier.
 * What the app analyses and labels comes from the data (`trimPoint`).
 */
export function lastCompleteYear(now = new Date()): number {
  return now.getUTCFullYear() - 1;
}

/** Last year with all 12 months, or null when no year is complete. */
export function lastFullYear(values: (number | null)[], start: number): number | null {
  for (let y = Math.floor(values.length / 12) - 1; y >= 0; y--) {
    if (values.slice(y * 12, y * 12 + 12).every((v) => v !== null)) return start + y;
  }
  return null;
}

const newest = (years: (number | null)[]): number | null => years.reduce((a, b) => (a === null ? b : b === null ? a : Math.max(a, b)), null);

/**
 * NASA answers a request for an unfinished year with the months it has so far
 * (docs/DATA_NOTES.md §2). Cut the years that no variable has finished, so
 * `end` is always a year with data behind it. Null = no data at all.
 */
export function trimPoint(d: PointDataset): PointDataset | null {
  if (!Object.values(d.params).some((vals) => vals.some((v) => v !== null))) return null;
  const end = newest(Object.values(d.params).map((vals) => lastFullYear(vals, d.start))) ?? d.end;
  if (end >= d.end) return d;
  const len = (end - d.start + 1) * 12;
  return { ...d, end, params: Object.fromEntries(Object.entries(d.params).map(([code, vals]) => [code, vals.slice(0, len)])) };
}

/** The same for a grid of one variable. */
export function trimRegional(d: RegionalDataset): RegionalDataset | null {
  if (!d.values.some((cell) => cell?.some((v) => v !== null))) return null;
  const end = newest(d.values.map((cell) => (cell ? lastFullYear(cell, d.start) : null))) ?? d.end;
  if (end >= d.end) return d;
  const len = (end - d.start + 1) * 12;
  return { ...d, end, values: d.values.map((cell) => cell?.slice(0, len) ?? null) };
}

export function pointUrl(req: PointRequest): string {
  const params = [...new Set(req.params)].sort();
  if (params.length > MAX_POINT_PARAMS) throw new Error(`POWER allows at most ${MAX_POINT_PARAMS} parameters per request`);
  const q = new URLSearchParams({
    parameters: params.join(','),
    community: 'AG',
    longitude: String(round(req.lon)),
    latitude: String(round(req.lat)),
    start: String(req.start),
    end: String(req.end),
    format: 'JSON',
  });
  return `${powerBase()}/api/temporal/monthly/point?${q}`;
}

/** Clamp a bbox to POWER's 2°–10° per-axis limits, keeping its centre. */
export function clampBBox(b: BBox): BBox {
  const fix = (lo: number, hi: number, min: number, max: number, limLo: number, limHi: number): [number, number] => {
    let c = (lo + hi) / 2;
    let w = Math.min(REGION_MAX_DEG, Math.max(REGION_MIN_DEG, hi - lo));
    c = Math.min(limHi - w / 2, Math.max(limLo + w / 2, c));
    w = Math.min(w, max - min);
    return [round(c - w / 2, 3), round(c + w / 2, 3)];
  };
  const [latMin, latMax] = fix(b.latMin, b.latMax, -90, 90, -90, 90);
  const [lonMin, lonMax] = fix(b.lonMin, b.lonMax, -180, 180, -180, 180);
  return { latMin, latMax, lonMin, lonMax };
}

export function regionalUrl(req: RegionalRequest): string {
  const b = clampBBox(req.bbox);
  const q = new URLSearchParams({
    'latitude-min': String(b.latMin),
    'latitude-max': String(b.latMax),
    'longitude-min': String(b.lonMin),
    'longitude-max': String(b.lonMax),
    parameters: req.param,
    community: 'AG',
    start: String(req.start),
    end: String(req.end),
    format: 'JSON',
  });
  return `${powerBase()}/api/temporal/monthly/regional?${q}`;
}

interface PowerHeader {
  fill_value?: number;
  sources?: string[];
  api?: { version?: string };
  start?: string;
  end?: string;
}

interface PowerPointResponse {
  geometry?: { coordinates?: number[] };
  properties?: { parameter?: Record<string, Record<string, number>> };
  header?: PowerHeader;
  parameters?: Record<string, { units?: string; longname?: string }>;
  messages?: string[];
}

interface PowerRegionalResponse {
  features?: { geometry: { coordinates: number[] }; properties: { parameter: Record<string, Record<string, number>> } }[];
  header?: PowerHeader;
  parameters?: Record<string, { units?: string }>;
  messages?: string[];
}

/** Body text, reporting every piece that arrives. */
async function readText(res: Response, alive: () => void): Promise<string> {
  if (!res.body) return res.text();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    alive();
    text += decoder.decode(value, { stream: true });
  }
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  return queue.run(() =>
    withRetry(
      () =>
        untilSilent(
          async (sig, alive) => {
            const res = await fetch(url, { signal: sig });
            alive();
            const text = await readText(res, alive);
            if (!res.ok) {
              let msg = `POWER request failed (HTTP ${res.status})`;
              try {
                const j = JSON.parse(text) as { messages?: string[] };
                if (j.messages?.length) msg = j.messages.join(' ');
              } catch {
                /* not JSON */
              }
              throw new HttpError(res.status, text, msg);
            }
            return JSON.parse(text) as T;
          },
          { signal },
        ),
      { signal },
    ),
  );
}

/** An answer without a single value is a failure, not data. */
const orEmptyError = <T>(d: T | null): T => {
  if (d === null) throw new Error('POWER answered without any values');
  return d;
};

/** Monthly values from `start`-01 to `end`-12 (month 13 dropped, fill → null). */
export function toMonthlyArray(obj: Record<string, number> | undefined, start: number, end: number, fill = -999): (number | null)[] {
  const out: (number | null)[] = [];
  for (let y = start; y <= end; y++) {
    for (let m = 1; m <= 12; m++) {
      const v = obj?.[`${y}${String(m).padStart(2, '0')}`];
      out.push(typeof v === 'number' && v !== fill && Number.isFinite(v) ? v : null);
    }
  }
  return out;
}

export function parsePointResponse(json: PowerPointResponse, req: PointRequest, url: string): PointDataset {
  const fill = json.header?.fill_value ?? -999;
  const params: Record<string, (number | null)[]> = {};
  const units: Record<string, string> = {};
  for (const code of req.params) {
    params[code] = toMonthlyArray(json.properties?.parameter?.[code], req.start, req.end, fill);
    units[code] = json.parameters?.[code]?.units ?? '';
  }
  const coords = json.geometry?.coordinates ?? [];
  return {
    kind: 'point',
    v: 1,
    lat: round(req.lat),
    lon: round(req.lon),
    elevation: typeof coords[2] === 'number' ? coords[2] : null,
    start: req.start,
    end: req.end,
    params,
    units,
    sources: json.header?.sources ?? [],
    apiVersion: json.header?.api?.version ?? '',
    fetchedAt: new Date().toISOString(),
    url,
  };
}

export function parseRegionalResponse(json: PowerRegionalResponse, req: RegionalRequest, url: string): RegionalDataset {
  const fill = json.header?.fill_value ?? -999;
  const feats = json.features ?? [];
  const lats = [...new Set(feats.map((f) => round(f.geometry.coordinates[1], 4)))].sort((a, b) => a - b);
  const lons = [...new Set(feats.map((f) => round(f.geometry.coordinates[0], 4)))].sort((a, b) => a - b);
  const values: RegionalDataset['values'] = new Array(lats.length * lons.length).fill(null);
  for (const f of feats) {
    const i = lats.indexOf(round(f.geometry.coordinates[1], 4));
    const j = lons.indexOf(round(f.geometry.coordinates[0], 4));
    values[i * lons.length + j] = toMonthlyArray(f.properties.parameter[req.param], req.start, req.end, fill);
  }
  return {
    kind: 'regional',
    v: 1,
    param: req.param,
    bbox: clampBBox(req.bbox),
    lats,
    lons,
    start: req.start,
    end: req.end,
    values,
    units: json.parameters?.[req.param]?.units ?? '',
    sources: json.header?.sources ?? [],
    apiVersion: json.header?.api?.version ?? '',
    fetchedAt: new Date().toISOString(),
    url,
  };
}

/**
 * Live point request. If the requested end year is rejected (e.g. not yet
 * available), retries once with end − 1.
 */
export async function fetchPointLive(req: PointRequest, signal?: AbortSignal): Promise<PointDataset> {
  const ask = async (r: PointRequest) => {
    const url = pointUrl(r);
    return orEmptyError(trimPoint(parsePointResponse(await fetchJson<PowerPointResponse>(url, signal), r, url)));
  };
  try {
    return await ask(req);
  } catch (err) {
    if (err instanceof HttpError && err.status === 422 && req.end > req.start + 1) return ask({ ...req, end: req.end - 1 });
    throw err;
  }
}

export async function fetchRegionalLive(req: RegionalRequest, signal?: AbortSignal): Promise<RegionalDataset> {
  const url = regionalUrl(req);
  return orEmptyError(trimRegional(parseRegionalResponse(await fetchJson<PowerRegionalResponse>(url, signal), req, url)));
}
