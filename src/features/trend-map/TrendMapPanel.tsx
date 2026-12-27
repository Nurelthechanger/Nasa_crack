import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Feature, FeatureCollection } from 'geojson';
import { ALL_CODES, CATALOG, type VarCode } from '../../data/catalog';
import { loadRegional } from '../../data/loader';
import { clampBBox, FIRST_YEAR } from '../../data/power';
import type { BBox, Loaded, RegionalDataset } from '../../data/types';
import { useT } from '../../content/i18n';
import { TREND_REGIONS } from '../../content/places';
import { Term } from '../../components/Term';
import { Icon } from '../../components/Icon';
import { ProvenanceChip } from '../../components/ProvenanceChip';
import { YearBars } from '../../components/YearBars';
import { fmt, fmtLatLon, fmtPEq, fmtSigned, withUnits } from '../../lib/format';
import { DIVERGING, divergingColor, familyOf } from '../../lib/palette';
import { annualAggregate, sliceYears } from '../../stats';
import { regionalCellRecords } from '../../data/adapters';
import { END_YEAR, effectivePeriod, usePointEntry, useStore } from '../../state/store';
import { analysisWorker } from '../../workers/client';
import type { TrendMapResult } from '../../workers/analysisCore';
import type { MapOverlay } from '../map/GlobeMap';
import { requestBox } from '../region/regionSeries';

function hereBBox(lat: number, lon: number): BBox {
  return clampBBox({ latMin: Math.floor(lat) - 5, latMax: Math.floor(lat) + 5, lonMin: Math.floor(lon) - 5, lonMax: Math.floor(lon) + 5 });
}

export function buildOverlay(res: TrendMapResult, param: string, bbox: BBox): MapOverlay {
  const hl = res.dLat / 2;
  const ho = res.dLon / 2;
  const cells: Feature[] = res.cells
    .filter((c) => Number.isFinite(c.sen))
    .map((c) => ({
      type: 'Feature',
      properties: { idx: c.idx, color: divergingColor(c.sen, res.scaleMax, param), sig: c.significant },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [c.lon - ho, c.lat - hl],
            [c.lon + ho, c.lat - hl],
            [c.lon + ho, c.lat + hl],
            [c.lon - ho, c.lat + hl],
            [c.lon - ho, c.lat - hl],
          ],
        ],
      },
    }));
  const stipple: Feature[] = res.cells
    .filter((c) => c.significant)
    .map((c) => ({ type: 'Feature', properties: { idx: c.idx }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } }));
  return {
    cells: { type: 'FeatureCollection', features: cells } as FeatureCollection,
    stipple: { type: 'FeatureCollection', features: stipple } as FeatureCollection,
    bounds: [
      [bbox.lonMin, bbox.latMin],
      [bbox.lonMax, bbox.latMax],
    ],
  };
}

export function Legend({ param, max }: { param: string; max: number }) {
  const t = useT();
  const meta = (CATALOG as Record<string, { annualUnits: string }>)[param];
  const stops = DIVERGING[familyOf(param)];
  const inverted = param === 'FROST_DAYS';
  const grad = `linear-gradient(90deg, ${(inverted ? [...stops].reverse() : stops).join(',')})`;
  return (
    <div className="max-w-md space-y-1.5" aria-label={t.trendMap.legendSlope(meta?.annualUnits ?? '')}>
      <div className="text-[13px] text-ink-2">{t.trendMap.legendSlope(meta?.annualUnits ?? '')}</div>
      <div className="h-3 rounded-full" style={{ background: grad }} />
      <div className="num flex justify-between text-[13px] text-ink-3">
        <span>{fmtSigned(-max)}</span>
        <span>0</span>
        <span>{fmtSigned(max)}</span>
      </div>
      <div className="flex items-center gap-2 text-[13px] text-ink-2">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-white bg-black" aria-hidden="true" />
        {t.trendMap.legendSig}
      </div>
    </div>
  );
}

type Grid =
  | { status: 'idle' | 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; param: VarCode; region: string | null; loaded: Loaded<RegionalDataset> };

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function TrendMapPanel({ onOverlay }: { onOverlay: (o: MapOverlay | null, onCell?: (i: number) => void) => void }) {
  const t = useT();
  const { mapRegion, setMapRegion, place, varCode, period, openAt, regionBox } = useStore();
  const region = TREND_REGIONS.find((r) => r.id === mapRegion);
  const params: VarCode[] = region ? region.params : ALL_CODES;
  const [picked, setPicked] = useState<VarCode>(varCode);
  const param = params.includes(picked) ? picked : params[0];
  const [grid, setGrid] = useState<Grid>({ status: 'idle' });
  const [res, setRes] = useState<TrendMapResult | null>(null);
  const [cell, setCell] = useState<number | null>(null);
  const job = useRef<AbortController | null>(null);
  const fitted = useRef<Grid | null>(null);
  // a chosen analysis region is mapped as it is (same request as its area average); otherwise 10° around the pin
  const bbox = useMemo(() => region?.bbox ?? (regionBox ? requestBox(regionBox) : hereBBox(place.lat, place.lon)), [region, regionBox, place.lat, place.lon]);
  // a map is shown only under the variable and region it was made for
  const shown = grid.status === 'ready' && grid.param === param && grid.region === mapRegion ? grid : null;
  const spot = usePointEntry(place)?.loaded?.data;
  const [from, to] = effectivePeriod(param, period, (shown?.loaded.data ?? spot)?.end ?? END_YEAR);

  const clear = useCallback(() => {
    job.current?.abort();
    job.current = null;
    setGrid({ status: 'idle' });
    setRes(null);
    setCell(null);
    onOverlay(null);
  }, [onOverlay]);

  const load = async () => {
    clear();
    const ctrl = new AbortController();
    job.current = ctrl;
    setGrid({ status: 'loading' });
    try {
      const loaded = await loadRegional({ bbox, param, start: FIRST_YEAR, end: END_YEAR }, { signal: ctrl.signal });
      if (!ctrl.signal.aborted) setGrid({ status: 'ready', param, region: mapRegion, loaded });
    } catch (e) {
      if (!ctrl.signal.aborted) setGrid({ status: 'error', error: reasonOf(e) });
    }
  };

  // Another region or variable: take the old map away. Bundled regions are
  // instant and offline, so those are drawn straight away.
  useEffect(() => {
    if (region) void load();
    return clear;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapRegion, param, clear]);

  // the pin moved on before its map arrived
  const box = Object.values(bbox).join();
  useEffect(() => {
    if (!region && grid.status === 'loading') clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box]);

  // Another period only needs new tests, not a new download.
  useEffect(() => {
    if (grid.status !== 'ready') return;
    let alive = true;
    analysisWorker()
      .trendMap({ data: grid.loaded.data, period: [from, to] })
      .then(
        (r) => {
          if (!alive) return;
          const overlay = buildOverlay(r, grid.param, grid.loaded.data.bbox);
          setRes(r);
          onOverlay(fitted.current === grid ? { ...overlay, bounds: undefined } : overlay, setCell);
          fitted.current = grid;
        },
        (e: unknown) => alive && setGrid({ status: 'error', error: reasonOf(e) }),
      );
    return () => {
      alive = false;
    };
  }, [grid, from, to, onOverlay]);

  const selected = shown && res && cell !== null ? res.cells[cell] : null;
  const cellSpark = useMemo(() => {
    if (!selected || !shown) return [];
    return annualAggregate(sliceYears(regionalCellRecords(shown.loaded.data, selected.idx), from, to), CATALOG[param].agg)
      .filter((a) => Number.isFinite(a.value))
      .map((a) => [a.year, a.value] as [number, number]);
  }, [selected, shown, param, from, to]);
  const busy = grid.status === 'loading' || (!!shown && !res);

  return (
    <section className="section space-y-4" aria-labelledby="tm-title" data-tour="trendmap-panel">
      <div className="flex items-start justify-between gap-2">
        <h3 id="tm-title" className="text-[26px] font-semibold leading-tight tracking-[-0.025em]">
          {t.trendMap.title}
        </h3>
        <button type="button" onClick={() => setMapRegion(null)} className="icon-btn" aria-label={t.trendMap.hide} title={t.trendMap.hide}>
          <Icon name="close" />
        </button>
      </div>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        <label className="text-[13px] text-ink-3">
          {t.trendMap.regionLabel}
          <select value={mapRegion ?? 'here'} onChange={(e) => setMapRegion(e.target.value)} className="field mt-1 block h-12 w-full text-[16px] text-ink-1">
            <option value="here">{t.trendMap.current}</option>
            {TREND_REGIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[13px] text-ink-3">
          {t.trendMap.variable}
          <select value={param} onChange={(e) => setPicked(e.target.value as VarCode)} className="field mt-1 block h-12 w-full text-[16px] text-ink-1">
            {params.map((c) => (
              <option key={c} value={c}>
                {t.vars[c].name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" onClick={() => void load()} disabled={busy} className="btn">
          {t.trendMap.run}
        </button>
        <span className="text-[13px] text-ink-3">
          {from}–{to}, {fmt(bbox.latMax - bbox.latMin, 0)}° × {fmt(bbox.lonMax - bbox.lonMin, 0)}°
        </span>
        {shown && <ProvenanceChip loaded={shown.loaded} />}
      </div>
      {grid.status === 'idle' && <p className="text-[14px] text-ink-3">{t.trendMap.idle}</p>}
      {busy && <div className="skeleton h-16" aria-busy="true" />}
      {grid.status === 'error' && (
        <p role="alert" className="text-[14px] text-warn">
          {t.trendMap.error} <span className="text-ink-3">({grid.error})</span>
          <button type="button" className="link ml-1" onClick={() => void load()}>
            {t.common.retry}
          </button>
        </p>
      )}
      {shown && res && (
        <>
          <Legend param={param} max={res.scaleMax} />
          <p role="status">
            {t.trendMap.summary(res.nPos, res.nNeg, res.nTests)}
          </p>
          {res.nSignificant === 0 && <p className="text-[14px] text-ink-2">{t.trendMap.noneSig}</p>}
          <p className="max-w-[75ch] text-[13px] text-ink-3">
            <Term id="q-value">FDR</Term>: {t.trendMap.fdrHelp}
          </p>
          <p className="text-[13px] text-ink-3">{t.trendMap.clickCell}</p>
          {selected && (
            <div className="rounded-2xl bg-surface-2 p-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[14px] text-ink-2">
                <span>{fmtLatLon(selected.lat, selected.lon)}</span>
                <span>
                  Sen {withUnits(fmtSigned(selected.sen), CATALOG[param].annualUnits)} {t.common.perDecade}, {fmtPEq(selected.p)}
                  {selected.significant ? ', FDR ✓' : ''}
                </span>
              </div>
              <YearBars years={cellSpark} code={param} verdict={selected.significant ? 'significant' : 'not-significant'} height={72} label={t.scan.sparkLabel(t.vars[param].name)} />
              {selected.step && (
                <p className="mt-2 text-[14px]">
                  <Icon name="warning" size={15} className="mr-1.5 inline -translate-y-px text-warn" />
                  {t.warnings['possible-step']}
                </p>
              )}
              <button type="button" className="btn mt-3" onClick={() => openAt({ lat: selected.lat, lon: selected.lon }, param, period)}>
                {t.scan.open}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
