import { useEffect } from 'react';
import { create } from 'zustand';
import { ALL_CODES, defaultStartYear, type VarCode } from '../data/catalog';
import { loadPoint } from '../data/loader';
import { FIRST_YEAR, lastCompleteYear } from '../data/power';
import type { BBox, Loaded, PointDataset } from '../data/types';
import { MIN_SPAN } from '../features/analysis/period';
import { boxAround, DEFAULT_REGION_SIZE, recentre } from '../features/region/regionSeries';
import { untangle } from '../features/site-score/polygon';
import type { AnalysisBasis } from '../stats/analyze';
import { buildHash, parseHash, type Mode, type PlaceRef, type UrlState } from './url';
import { writeUrl } from '../lib/history';
import { PRESETS } from '../content/places';
import { BUILDING_TYPES, type BuildingType } from '../content/siteRules';

export type Theme = 'dark' | 'light';

export interface PointEntry {
  status: 'loading' | 'ready' | 'error';
  loaded?: Loaded<PointDataset>;
  error?: string;
}

export interface ChartToggles {
  raw: boolean;
  ma: boolean;
  annual: boolean;
  trend: boolean;
}

export interface AppState {
  mode: Mode;
  theme: Theme;
  place: PlaceRef;
  varCode: VarCode;
  /** null = default period for the variable */
  period: [number, number] | null;
  basis: AnalysisBasis;
  anomalies: boolean;
  show: ChartToggles;
  scanOpen: boolean;
  mapRegion: string | null;
  sherlockOpen: boolean;
  /** The question Sherlock was opened with; empty = none. */
  sherlockQuestion: string;
  compareA: PlaceRef;
  compareB: PlaceRef;
  caseId: string | null;
  caseStep: number;
  points: Record<string, PointEntry>;
  /** Region analysis: null = one grid cell at `place`; a box = area average over it */
  regionBox: BBox | null;
  /** Site check panel: null = closed */
  siteType: BuildingType | null;
  /** Polygon ring [lon, lat] (open ring) */
  siteRing: [number, number][];
  siteClosed: boolean;
  siteDrawing: boolean;

  setMode: (m: Mode) => void;
  setTheme: (t: Theme) => void;
  setPlace: (p: PlaceRef) => void;
  /** Show one variable at one spot (from the Trend Map or Sherlock) in a single step. */
  openAt: (p: PlaceRef, v: VarCode, period: [number, number] | null) => void;
  setVar: (v: VarCode) => void;
  setPeriod: (p: [number, number] | null) => void;
  setBasis: (b: AnalysisBasis) => void;
  setAnomalies: (a: boolean) => void;
  toggleSeries: (k: keyof ChartToggles) => void;
  setScanOpen: (o: boolean) => void;
  setMapRegion: (r: string | null) => void;
  setSherlockOpen: (o: boolean) => void;
  /** Open Sherlock with a question asked elsewhere on the page. */
  askSherlock: (question: string) => void;
  setCompare: (which: 'a' | 'b', p: PlaceRef) => void;
  swapCompare: () => void;
  openCase: (id: string | null, step?: number) => void;
  setCaseStep: (s: number) => void;
  applyUrl: (u: UrlState) => void;
  /** Load a place once. With a `signal`, the request is dropped when everyone who asked for it has left. */
  ensurePoint: (p: PlaceRef, opts?: { force?: boolean; signal?: AbortSignal }) => Promise<void>;
  /** Switch between point (null) and region analysis; `true` = default box around the place. */
  setRegionBox: (b: BBox | null | true) => void;
  setSiteType: (t: BuildingType | null) => void;
  setSiteRing: (ring: [number, number][], closed: boolean) => void;
  setSiteDrawing: (d: boolean) => void;
}

/** Newest year to ask for. Labels and periods use the last year the data really have (`lastYearOf`). */
export const END_YEAR = lastCompleteYear();
const bishkek = PRESETS[0];

export const pointKey = (p: { lat: number; lon: number }) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;

function initialTheme(): Theme {
  try {
    const t = localStorage.getItem('etd-theme');
    if (t === 'light' || t === 'dark') return t;
  } catch {
    /* storage blocked */
  }
  return 'light';
}

/** A request under way, how many callers still wait for it, and how to drop it. */
interface Flight {
  job: Promise<void>;
  waiting: number;
  drop: () => void;
}
const inflight = new Map<string, Flight>();

/** Count a caller in. The last one to leave drops the request, which frees its slot for the next place. */
function join(f: Flight, signal?: AbortSignal): Promise<void> {
  f.waiting++;
  const leave = () => {
    f.waiting--;
    if (!f.waiting) f.drop();
  };
  signal?.addEventListener('abort', leave, { once: true });
  return f.job;
}

/** A new page starts at its top (Back keeps the browser's own scroll position). */
const toTop = () => {
  if (typeof window !== 'undefined') window.scrollTo(0, 0);
};

export const useStore = create<AppState>((set, get) => ({
  mode: 'explore',
  theme: initialTheme(),
  place: { lat: bishkek.lat, lon: bishkek.lon, name: bishkek.name },
  varCode: 'T2M',
  period: null,
  basis: 'annual',
  anomalies: true,
  show: { raw: true, ma: true, annual: true, trend: true },
  scanOpen: false,
  mapRegion: null,
  sherlockOpen: false,
  sherlockQuestion: '',
  compareA: { lat: 44.5, lon: 78.125, name: 'Ili River plains' },
  compareB: { lat: 43.0, lon: 77.5, name: 'Zailiysky Alatau (above Almaty)' },
  caseId: null,
  caseStep: 0,
  points: {},
  regionBox: null,
  siteType: null,
  siteRing: [],
  siteClosed: false,
  siteDrawing: false,

  setMode: (mode) => {
    set({ mode });
    toTop();
  },
  setTheme: (theme) => {
    // before React re-renders: the charts read the CSS variables in their effects,
    // which run ahead of the App effect that used to set this
    if (typeof document !== 'undefined') document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('etd-theme', theme);
    } catch {
      /* ignore */
    }
    set({ theme });
  },
  // in region mode the box follows the pin (same size, new centre)
  setPlace: (place) => set((s) => ({ place, scanOpen: false, regionBox: s.regionBox ? recentre(s.regionBox, place.lat, place.lon) : null })),
  openAt: (place, varCode, period) => set({ place, varCode, period, regionBox: null, scanOpen: false }),
  setRegionBox: (b) => set((s) => ({ regionBox: b === true ? boxAround(s.place.lat, s.place.lon, DEFAULT_REGION_SIZE) : b, scanOpen: b ? false : s.scanOpen })),
  setVar: (varCode) => set({ varCode, period: null }),
  setPeriod: (period) => set({ period }),
  setBasis: (basis) => set({ basis }),
  setAnomalies: (anomalies) => set({ anomalies }),
  toggleSeries: (k) => set((s) => ({ show: { ...s.show, [k]: !s.show[k] } })),
  setScanOpen: (scanOpen) => set({ scanOpen }),
  setMapRegion: (mapRegion) => set({ mapRegion }),
  setSherlockOpen: (sherlockOpen) => set({ sherlockOpen, sherlockQuestion: '' }),
  askSherlock: (sherlockQuestion) => set({ sherlockOpen: true, sherlockQuestion }),
  setCompare: (which, p) => set(which === 'a' ? { compareA: p } : { compareB: p }),
  swapCompare: () => set((s) => ({ compareA: s.compareB, compareB: s.compareA })),
  openCase: (caseId, step = 0) => {
    set({ caseId, caseStep: step, mode: 'cases' });
    toTop();
  },
  setCaseStep: (caseStep) => set({ caseStep }),
  applyUrl: (u) =>
    set((s) => ({
      mode: u.mode,
      place: u.place ?? s.place,
      varCode: u.varCode ?? s.varCode,
      period: u.period ?? (u.varCode && u.varCode !== s.varCode ? null : s.period),
      basis: u.basis ?? 'annual',
      anomalies: u.anomalies ?? true,
      compareA: u.compareA ?? s.compareA,
      compareB: u.compareB ?? s.compareB,
      caseId: u.mode === 'cases' ? (u.caseId ?? null) : s.caseId,
      caseStep: u.caseStep ?? 0,
      scanOpen: u.scan ?? false,
      mapRegion: u.map ?? null,
      regionBox: u.mode === 'explore' && u.box ? { latMin: u.box[0], lonMin: u.box[1], latMax: u.box[2], lonMax: u.box[3] } : null,
      siteType: u.site && (BUILDING_TYPES as string[]).includes(u.site) ? (u.site as BuildingType) : null,
      siteRing: u.poly ? untangle(u.poly) : u.site ? s.siteRing : [],
      siteClosed: u.poly ? true : u.site ? s.siteClosed : false,
      siteDrawing: false,
    })),
  setSiteType: (siteType) => set(siteType ? { siteType } : { siteType: null, siteDrawing: false }),
  setSiteRing: (ring, siteClosed) => set({ siteRing: siteClosed ? untangle(ring) : ring, siteClosed }),
  setSiteDrawing: (siteDrawing) => set({ siteDrawing }),
  ensurePoint: async (p, opts = {}) => {
    const key = pointKey(p);
    const running = inflight.get(key);
    if (!opts.force && running) return join(running, opts.signal);
    if (!opts.force && get().points[key]?.status === 'ready') return;
    running?.drop();
    const update = (entry: PointEntry | null) =>
      set((s) => {
        const { [key]: old, ...rest } = s.points;
        return { points: entry ? { ...rest, [key]: { loaded: old?.loaded, ...entry } } : rest };
      });
    update({ status: 'loading' });
    const ctrl = new AbortController();
    const current = () => inflight.get(key) === mine;
    const mine: Flight = {
      waiting: 0,
      drop: () => {
        ctrl.abort();
        if (!current()) return;
        inflight.delete(key);
        const kept = get().points[key]?.loaded;
        update(kept ? { status: 'ready', loaded: kept } : null); // asked for again on the next visit
      },
      job: loadPoint({ lat: p.lat, lon: p.lon, params: ALL_CODES, start: FIRST_YEAR, end: END_YEAR }, { preferLive: opts.force, signal: ctrl.signal })
        .then(
          (loaded) => current() && update({ status: 'ready', loaded }),
          (err: unknown) => current() && update({ status: 'error', error: err instanceof Error ? err.message : String(err) }),
        )
        .then(() => {
          if (current()) inflight.delete(key);
        }),
    };
    inflight.set(key, mine);
    return join(mine, opts.signal);
  },
}));

/**
 * Effective analysis period for a variable (default = homogeneous segment →
 * the last year in the data). A period from a link is moved inside the data.
 */
export function effectivePeriod(varCode: VarCode, period: [number, number] | null, dataEnd: number): [number, number] {
  if (!period) return [defaultStartYear(varCode), dataEnd];
  const to = Math.max(FIRST_YEAR + MIN_SPAN, Math.min(dataEnd, period[1]));
  return [Math.min(Math.max(FIRST_YEAR, period[0]), to - MIN_SPAN), to];
}

/** Current view → URL state (for the hash and share links). */
export function toUrlState(s: AppState): UrlState {
  return {
    mode: s.mode,
    place: s.place,
    varCode: s.varCode,
    period: s.period ?? undefined,
    basis: s.basis,
    anomalies: s.anomalies,
    compareA: s.compareA,
    compareB: s.compareB,
    caseId: s.caseId ?? undefined,
    caseStep: s.caseStep,
    scan: s.scanOpen,
    map: s.mapRegion ?? undefined,
    box: s.regionBox ? [s.regionBox.latMin, s.regionBox.lonMin, s.regionBox.latMax, s.regionBox.lonMax] : undefined,
    site: s.siteType ?? undefined,
    poly: s.siteType && s.siteClosed ? s.siteRing : undefined,
  };
}

let syncing = false;

/** What Back returns to. Everything else in the address (variable, period, case step…) updates in place. */
const pageOf = (s: AppState) => (s.mode === 'explore' ? `explore ${pointKey(s.place)}` : s.mode === 'cases' ? `cases ${s.caseId}` : s.mode);

/** Two-way sync between the store and location.hash. Call once at start-up. */
export function startUrlSync(): () => void {
  let page = '';
  const fromHash = () => {
    if (location.hash) {
      syncing = true;
      useStore.getState().applyUrl(parseHash(location.hash));
      syncing = false;
    }
    page = pageOf(useStore.getState());
  };
  fromHash();
  const unsub = useStore.subscribe((s) => {
    if (syncing) return;
    const h = buildHash(toUrlState(s));
    const newPage = pageOf(s) !== page;
    page = pageOf(s);
    if (h !== location.hash) writeUrl(h, newPage);
  });
  // Back and Forward: read the address at once. hashchange comes a moment later, and an answer arriving
  // in between would write the view we are leaving over the one we return to.
  const onMove = () => {
    if (location.hash !== buildHash(toUrlState(useStore.getState()))) fromHash();
  };
  const moves = ['popstate', 'hashchange'] as const;
  for (const e of moves) window.addEventListener(e, onMove);
  return () => {
    unsub();
    for (const e of moves) window.removeEventListener(e, onMove);
  };
}

export function shareUrl(): string {
  return `${location.origin}${location.pathname}${buildHash(toUrlState(useStore.getState()))}`;
}

/** Load a place for as long as a component shows it. */
export function usePlaceData(p: PlaceRef): void {
  const ensurePoint = useStore((s) => s.ensurePoint);
  useEffect(() => {
    const ctrl = new AbortController();
    void ensurePoint(p, { signal: ctrl.signal });
    return () => ctrl.abort();
  }, [p, ensurePoint]);
}

export function usePointEntry(p: PlaceRef): PointEntry | undefined {
  return useStore((s) => s.points[pointKey(p)]);
}
