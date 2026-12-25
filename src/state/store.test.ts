import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectivePeriod } from './store';

const fromDisk = (path: string) => new Response(readFileSync(join(process.cwd(), 'public', path)));
const tick = () => new Promise((r) => setTimeout(r, 20));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the period under analysis', () => {
  it('ends with the data', () => {
    expect(effectivePeriod('T2M', null, 2025)).toEqual([1981, 2025]);
    expect(effectivePeriod('CLOUD_AMT', null, 2024)).toEqual([2001, 2024]);
    expect(effectivePeriod('T2M', [1997, 2026], 2025)).toEqual([1997, 2025]);
  });
  it('a link to years outside the data still opens on real years', () => {
    expect(effectivePeriod('T2M', [2030, 2040], 2025)).toEqual([2023, 2025]);
    expect(effectivePeriod('T2M', [1900, 1950], 2025)).toEqual([1981, 1983]);
  });
});

describe('on 1 January, offline', () => {
  it('the first screen opens with its bundled data', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T00:30:00Z') });
    vi.stubGlobal('fetch', async (url: string) => (url.startsWith('/') ? fromDisk(url) : Promise.reject(new TypeError('Failed to fetch'))));
    vi.resetModules(); // the store reads the clock when it is loaded
    const { END_YEAR, pointKey, useStore } = await import('./store');
    expect(END_YEAR).toBe(2026);
    const { place, ensurePoint } = useStore.getState();
    await ensurePoint(place);
    expect(useStore.getState().points[pointKey(place)]).toMatchObject({ status: 'ready', loaded: { provenance: 'bundled', data: { end: 2025 } } });
  });
});

describe('moving on while NASA is silent', () => {
  const places = [50, 51, 52, 53].map((lat) => ({ lat, lon: 10 }));
  let asked: string[] = [];
  beforeEach(() => {
    asked = [];
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (url.startsWith('/')) return Promise.resolve(fromDisk(url));
      asked.push(new URL(url).searchParams.get('latitude')!);
      return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error)));
    });
    vi.resetModules();
  });

  it('the place on screen is always asked for, whatever hangs behind it', async () => {
    const { pointKey, useStore } = await import('./store');
    const { ensurePoint } = useStore.getState();
    for (const place of places) {
      const visit = new AbortController();
      void ensurePoint(place, { signal: visit.signal });
      await tick();
      expect(useStore.getState().points[pointKey(place)]?.status).toBe('loading');
      if (place !== places.at(-1)) visit.abort();
    }
    expect(asked).toEqual(['50', '51', '52', '53']);
    expect(Object.keys(useStore.getState().points)).toEqual([pointKey(places[3])]); // the others can be asked for again
  });

  it('a request two screens share goes on until both have left', async () => {
    const { pointKey, useStore } = await import('./store');
    const { ensurePoint } = useStore.getState();
    const [a, b] = [new AbortController(), new AbortController()];
    void ensurePoint(places[0], { signal: a.signal });
    void ensurePoint(places[0], { signal: b.signal });
    await tick();
    a.abort();
    expect(useStore.getState().points[pointKey(places[0])]?.status).toBe('loading');
    b.abort();
    expect(useStore.getState().points[pointKey(places[0])]).toBeUndefined();
    expect(asked).toHaveLength(1);
  });
});

describe('browser Back', () => {
  it('returns to the last place, also when data arrive at that very moment', async () => {
    const page = new EventTarget();
    const entries = [''];
    let at = 0;
    vi.stubGlobal('window', page);
    vi.stubGlobal('location', {
      get hash() {
        return entries[at];
      },
    });
    vi.stubGlobal('history', {
      state: null,
      pushState: (_state: unknown, _title: string, hash: string) => entries.splice(++at, entries.length, hash),
      replaceState: (_state: unknown, _title: string, hash: string) => (entries[at] = hash),
    });
    vi.resetModules();
    const { startUrlSync, useStore } = await import('./store');
    const stop = startUrlSync();
    useStore.getState().setPlace({ lat: 42.87, lon: 74.59, name: 'Bishkek' });
    useStore.getState().setPlace({ lat: 42, lon: 78.5, name: 'Tian Shan peaks' });
    const [bishkek, peaks] = entries.slice(-2);

    // the browser changes the address and says so twice: popstate at once, hashchange a moment later
    at--;
    page.dispatchEvent(new Event('popstate'));
    useStore.setState({ points: {} }); // in between, an answer arrives
    page.dispatchEvent(new Event('hashchange'));

    expect(useStore.getState().place.name).toBe('Bishkek');
    expect(entries.slice(-2)).toEqual([bishkek, peaks]);
    stop();
  });
});
