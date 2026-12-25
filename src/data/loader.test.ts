/**
 * What the app does when NASA is unreachable, late or empty, and when the year
 * changes. `public/data` is served from disk; NASA is played by `nasa`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lastYearOf, pointRecords } from './adapters';
import { ALL_CODES, type VarCode } from './catalog';
import { loadPoint, loadRegional } from './loader';

const saved = vi.hoisted(() => new Map<string, unknown>());
vi.mock('./cache', async (original) => ({
  ...(await original<typeof import('./cache')>()),
  cacheGet: async (key: string) => saved.get(key),
  cacheSet: async (key: string, value: unknown) => void saved.set(key, value),
}));

type Answer = (url: URL) => Response | Promise<Response>;
const offline: Answer = () => Promise.reject(new TypeError('Failed to fetch'));
let nasa: Answer = offline;
let asked = 0;

/** Monthly values the way POWER sends them: −999 from the first month it does not have yet. */
function power(url: URL, lastMonth: (code: string) => string): Response {
  const [from, to] = [Number(url.searchParams.get('start')), Number(url.searchParams.get('end'))];
  const parameter: Record<string, Record<string, number>> = {};
  for (const code of url.searchParams.get('parameters')!.split(',')) {
    const months: [string, number][] = [];
    for (let y = from; y <= to; y++) for (let m = 1; m <= 12; m++) months.push([`${y}${String(m).padStart(2, '0')}`, m]);
    parameter[code] = Object.fromEntries(months.map(([k, m]) => [k, k <= lastMonth(code) ? m : -999]));
  }
  return Response.json({ geometry: { coordinates: [10, 50, 100] }, properties: { parameter }, header: { fill_value: -999 } });
}

beforeEach(() => {
  saved.clear();
  asked = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('fetch', async (input: string) => {
    if (input.startsWith('/')) return new Response(readFileSync(join(process.cwd(), 'public', input)));
    asked++;
    return nasa(new URL(input));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  nasa = offline;
});

const elsewhere = { lat: 50, lon: 10, params: ALL_CODES as string[], start: 1981, end: 2026 };

describe('1 January: the newest year is not in the data yet', () => {
  it('bundled places and regions open offline, with the years they have', async () => {
    const bishkek = await loadPoint({ ...elsewhere, lat: 42.87, lon: 74.59 });
    expect(bishkek).toMatchObject({ provenance: 'bundled', data: { start: 1981, end: 2025 } });
    expect(bishkek.data.params.T2M).toHaveLength(45 * 12);
    const map = await loadRegional({ bbox: { latMin: 38, latMax: 48, lonMin: 70, lonMax: 80 }, param: 'SNODP', start: 1981, end: 2026 });
    expect(map).toMatchObject({ provenance: 'bundled', data: { end: 2025 } });
    expect(asked).toBe(0);
  });

  it('a live answer ends with the last finished year, for every variable on its own', async () => {
    const late = (code: string) => (code === 'CLOUD_AMT' ? '202511' : '202609'); // clouds arrive months later
    nasa = (url) => power(url, late);
    const { data } = await loadPoint(elsewhere);
    expect(data.end).toBe(2025);
    expect(data.params.T2M).toHaveLength(45 * 12);
    expect(lastYearOf(data, 'T2M')).toBe(2025);
    expect(lastYearOf(data, 'CLOUD_AMT')).toBe(2024);
    expect(pointRecords(data, 'CLOUD_AMT').at(-1)).toMatchObject({ year: 2024, month: 12 });
  });
});

describe('answers kept in the browser', () => {
  const at = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00Z`));

  it('without the newest year: asked for again after a week', async () => {
    at('2027-01-10');
    nasa = (url) => power(url, () => '202611');
    expect((await loadPoint(elsewhere)).provenance).toBe('live');
    at('2027-01-16');
    expect((await loadPoint(elsewhere)).provenance).toBe('cached');
    at('2027-06-01');
    nasa = (url) => power(url, () => '202704');
    expect(await loadPoint(elsewhere)).toMatchObject({ provenance: 'live', data: { end: 2026 } });
    at('2027-09-01');
    expect((await loadPoint(elsewhere)).provenance).toBe('cached'); // complete: good for half a year
    expect(asked).toBe(2);
  });

  it('an old copy is better than none when NASA does not answer', async () => {
    at('2027-01-10');
    nasa = (url) => power(url, () => '202611');
    await loadPoint(elsewhere);
    at('2027-03-01');
    nasa = () => new Response('{"messages":["down for maintenance"]}', { status: 400 });
    expect(await loadPoint(elsewhere)).toMatchObject({ provenance: 'cached', data: { end: 2025 }, fallbackReason: 'down for maintenance' });
  });

  it('an empty answer is an error and is never saved', async () => {
    nasa = (url) => power(url, () => '');
    await expect(loadPoint(elsewhere)).rejects.toThrow('without any values');
    await expect(loadRegional({ bbox: { latMin: 48, latMax: 52, lonMin: 8, lonMax: 12 }, param: 'T2M' satisfies VarCode, start: 1981, end: 2026 })).rejects.toThrow();
    expect(saved.size).toBe(0);
  });
});
