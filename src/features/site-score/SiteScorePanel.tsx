import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ALL_CODES } from '../../data/catalog';
import { loadPoint } from '../../data/loader';
import { FIRST_YEAR } from '../../data/power';
import type { Provenance } from '../../data/types';
import { useT } from '../../content/i18n';
import { BUILDING_TYPES, CLIMATE_FACTORS, CLIMATOLOGY_YEARS, TERRAIN_FACTORS, type FactorId } from '../../content/siteRules';
import { Icon } from '../../components/Icon';
import { fmt, fmtSigned } from '../../lib/format';
import { END_YEAR, useStore } from '../../state/store';
import { areaKm2, bboxOf, type Ring } from './polygon';
import { blockReason, climateStats, combineStats, samplePoints, scoreSite, trendInfo, type ClimateStats, type TrendInfo } from './siteScore';
import { fetchTerrain, type TerrainStats } from './terrain';

type Combined = ReturnType<typeof combineStats>;

interface EvalState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  done?: number;
  total?: number;
  stats?: Combined;
  trend?: TrendInfo;
  provenance?: Provenance[];
  /** The 30 years behind the climate numbers. */
  years?: [number, number];
  /** null = ground maps could not be read */
  terrain?: TerrainStats | null;
  error?: string;
}

/** Something to be careful about, in the same form as on the main page. */
function Caution({ children, alert = false }: { children: ReactNode; alert?: boolean }) {
  return (
    <p role={alert ? 'alert' : undefined} className="flex max-w-[70ch] gap-2.5 text-[14px]">
      <Icon name="warning" size={16} className="mt-[3px] shrink-0 text-warn" />
      <span>{children}</span>
    </p>
  );
}

/** The score as a number; the words next to it carry the meaning, not colour. */
function Score({ value }: { value: number | null }) {
  const t = useT();
  return (
    <p className="display whitespace-nowrap text-[68px] leading-[0.95]">
      {value ?? '?'}
      {value !== null && <span className="ml-1 text-[15px] font-normal tracking-normal text-ink-3">{t.site.outOf}</span>}
    </p>
  );
}

function detailLine(f: FactorId, s: ClimateStats, tr: TrendInfo, g: TerrainStats | null | undefined, t: ReturnType<typeof useT>): string {
  const d = t.site.detail;
  switch (f) {
    case 'land':
      return d.land(fmt((g?.waterFraction ?? NaN) * 100, 0));
    case 'slope':
      return d.slope(fmt((g?.gentleFraction ?? NaN) * 100, 0), fmt(g?.slopeMedian ?? NaN, 1), fmt(g?.resolutionM ?? NaN, 0));
    case 'altitude':
      return d.altitude(fmt(g?.elevMean ?? NaN, 0), fmt(g?.elevMax ?? NaN, 0));
    case 'landslide':
      return d.landslide(fmt((g?.landslideHigh ?? NaN) * 100, 0));
    case 'heat':
      return d.heat(fmt(s.hottestHour, 1), fmt(s.maxDewPoint, 1));
    case 'cold':
      return d.cold(fmt(s.coldestHour, 1), fmt(s.frostDays, 0));
    case 'rain':
      return d.rain(fmt(s.wettestMonth, 1), fmt(s.soilWetness, 2));
    case 'water':
      return d.water(fmt(s.annualPrecip, 0));
    case 'snow':
      return d.snow(fmt(s.maxSnow, 0));
    case 'wind':
      return d.wind(fmt(s.meanWind, 1));
    case 'solar':
      return d.solar(fmt(s.solar, 1));
    case 'trend':
      return d.trend(fmtSigned(tr.heatPerDecade, 2), tr.heatSignificant, fmtSigned(tr.precipPctPerDecade, 1), tr.precipSignificant);
  }
}

export default function SiteScorePanel() {
  const t = useT();
  const { siteType, setSiteType, siteRing, siteClosed, siteDrawing, setSiteRing, setSiteDrawing, place } = useStore();
  const [ev, setEv] = useState<EvalState>({ status: 'idle' });
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    panelRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);
  const type = siteType ?? 'hospital';

  const ready = siteClosed && siteRing.length >= 3;
  const box = ready ? bboxOf(siteRing) : null;
  const tooBig = !!box && (box.latMax - box.latMin > 10 || box.lonMax - box.lonMin > 10);
  const samples = useMemo(() => (ready && !tooBig ? samplePoints(siteRing) : []), [ready, tooBig, siteRing]);
  const area = ready ? areaKm2(siteRing) : 0;

  /** Score one outline. After `signal` fires the visitor is looking at another one: say nothing more. */
  const evaluate = async (ring: Ring, at: Ring, signal: AbortSignal) => {
    const show = (next: EvalState) => {
      if (!signal.aborted) setEv(next);
    };
    show({ status: 'loading', done: 0, total: at.length });
    let done = 0;
    const climateJob = Promise.all(
      at.map(async ([lon, lat]) => {
        const l = await loadPoint({ lat, lon, params: ALL_CODES, start: FIRST_YEAR, end: END_YEAR }, { signal });
        show({ status: 'loading', done: ++done, total: at.length });
        return l;
      }),
    );
    const terrainJob = fetchTerrain(ring, bboxOf(ring), signal).catch(() => null);
    const [climate, terrain] = await Promise.all([climateJob.then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e })), terrainJob]);
    if (!climate.ok) {
      // over open sea the climate request may fail — the ground maps still give a verdict
      if (terrain && blockReason(terrain)) show({ status: 'ready', terrain });
      else show({ status: 'error', error: climate.e instanceof Error ? climate.e.message : String(climate.e) });
      return;
    }
    const loaded = climate.v;
    const end = Math.min(...loaded.map((l) => l.data.end));
    show({
      status: 'ready',
      stats: combineStats(loaded.map((l) => climateStats(l.data))),
      trend: trendInfo(loaded[0].data),
      provenance: [...new Set(loaded.map((l) => l.provenance))],
      years: [end - CLIMATOLOGY_YEARS + 1, end],
      terrain,
    });
  };

  // (re)evaluate whenever a new closed polygon appears, or on "Try again"
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);
  const ringKey = ready && !tooBig ? JSON.stringify(siteRing) : '';
  useEffect(() => {
    if (!ringKey) {
      setEv({ status: 'idle' });
      return;
    }
    const ctrl = new AbortController();
    void evaluate(siteRing, samples, ctrl.signal);
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringKey, attempt]);

  const result = ev.status === 'ready' && ev.stats && ev.trend ? scoreSite(ev.stats.mean, ev.trend, type, ev.terrain) : null;
  // ground-only verdict (e.g. open ocean where climate data are unavailable)
  const groundOnlyBlock = ev.status === 'ready' && !ev.stats && ev.terrain ? blockReason(ev.terrain) : null;
  const blocked = result?.blocked ?? groundOnlyBlock;
  const blockedText = (() => {
    const g = ev.terrain;
    if (!blocked || !g) return null;
    if (blocked === 'water') return t.site.blocked.water(fmt(g.waterFraction * 100, 0));
    if (blocked === 'steep') return t.site.blocked.steep(fmt(g.gentleFraction * 100, 0));
    return t.site.blocked.altitude(fmt(g.elevMean, 0));
  })();

  const startDrawing = () => {
    setSiteRing([], false);
    setSiteDrawing(true);
  };
  const square = () => {
    const dLat = 10 / 111.32;
    const dLon = 10 / (111.32 * Math.cos((place.lat * Math.PI) / 180));
    setSiteDrawing(false);
    setSiteRing(
      [
        [place.lon - dLon, place.lat - dLat],
        [place.lon + dLon, place.lat - dLat],
        [place.lon + dLon, place.lat + dLat],
        [place.lon - dLon, place.lat + dLat],
      ].map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4] as [number, number]),
      true,
    );
  };
  const [explain, setExplain] = useState(false);
  const names = (list: FactorId[]) => list.map((f) => t.site.factors[f].name).join(', ');

  return (
    <section ref={panelRef} className="section scroll-mt-20 space-y-5" aria-labelledby="site-title" data-tour="site-panel">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h3 id="site-title" className="text-[26px] font-semibold leading-tight tracking-[-0.025em]">
            {t.site.title}
          </h3>
          <p className="mt-1 max-w-[70ch] text-[14px] text-ink-2">{t.site.intro}</p>
        </div>
        <button type="button" onClick={() => setSiteType(null)} className="icon-btn" aria-label={t.common.close}>
          <Icon name="close" />
        </button>
      </div>

      <div role="radiogroup" aria-label={t.site.typeLabel} className="flex flex-wrap gap-1.5">
        {BUILDING_TYPES.map((b) => (
          <button key={b} type="button" role="radio" aria-checked={type === b} onClick={() => setSiteType(b)} className="choice">
            {t.site.types[b]}
          </button>
        ))}
      </div>

      {/* drawing controls */}
      {siteDrawing ? (
        <div className="space-y-3" role="status">
          <div className="text-[14px]">
            <p>{t.site.drawing(siteRing.length)}</p>
            <p className="text-ink-3">{t.site.zoomTip}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={siteRing.length < 3}
              onClick={() => {
                setSiteRing(siteRing, true);
                setSiteDrawing(false);
              }}
            >
              {t.site.finish}
            </button>
            <button type="button" className="btn" disabled={!siteRing.length} onClick={() => setSiteRing(siteRing.slice(0, -1), false)}>
              {t.site.undo}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSiteDrawing(false);
                setSiteRing([], false);
              }}
            >
              {t.site.cancel}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={startDrawing} data-tour="site-draw">
            {ready ? t.site.redraw : t.site.draw}
          </button>
          <button type="button" className="btn whitespace-normal text-left" onClick={square}>
            {t.site.useSquare}
          </button>
          {ready && (
            <button type="button" className="btn" onClick={() => setSiteRing([], false)}>
              {t.site.clear}
            </button>
          )}
        </div>
      )}

      {ready && !tooBig && (
        <div className="max-w-[70ch] text-[13px] text-ink-3">
          <p>{t.site.areaInfo(fmt(area, area < 100 ? 1 : 0), samples.length)}</p>
          {area < 2500 && <p className="mt-0.5">{t.site.smallArea}</p>}
        </div>
      )}
      {tooBig && <Caution alert>{t.site.tooBig}</Caution>}

      {ev.status === 'loading' && (
        <div aria-busy="true" className="space-y-2 text-[14px]">
          <p className="text-ink-2">{t.site.evaluating(ev.done ?? 0, ev.total ?? 0)}</p>
          <p className="text-ink-3">{t.site.groundLoading}</p>
          <div className="skeleton h-32" />
        </div>
      )}
      {ev.status === 'error' && (
        <div className="space-y-3">
          <Caution alert>
            {t.site.error}
            <span className="block text-[13px] text-ink-3">{ev.error}</span>
          </Caution>
          <button type="button" className="btn" onClick={retry}>
            {t.common.retry}
          </button>
        </div>
      )}

      {groundOnlyBlock && (
        <div role="alert" className="grid items-start gap-x-8 gap-y-3 sm:grid-cols-[auto_1fr]">
          <Score value={0} />
          <div>
            <h4 className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">{t.site.blockedBand}</h4>
            <p className="mt-1 text-ink-2">{blockedText}</p>
          </div>
        </div>
      )}

      {result && ev.stats && ev.trend && (
        <div className="space-y-7" aria-live="polite">
          <div className="grid items-start gap-x-8 gap-y-3 sm:grid-cols-[auto_1fr]" data-testid="site-score">
            <Score value={result.incomplete && !blocked ? null : result.total} />
            <div className="space-y-3">
              <div>
                <h4 className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">{blocked ? t.site.blockedBand : result.incomplete ? t.site.incompleteBand : t.site.bands[result.band]}</h4>
                <p className="mt-1 text-[14px] text-ink-3">{t.site.scoreFor(t.site.types[type])}</p>
              </div>
              {blockedText && <Caution alert>{blockedText}</Caution>}
              {result.incomplete && !blocked && (
                <>
                  <Caution alert>{t.site.incomplete}</Caution>
                  <button type="button" className="btn" onClick={retry}>
                    {t.common.retry}
                  </button>
                </>
              )}
              <Caution>{t.site.seismic}</Caution>
              <div className="text-[14px] text-ink-2">
                <p>
                  {result.concerns.length ? (
                    <>
                      <span className="text-ink-3">{t.site.concerns}:</span> {names(result.concerns.slice(0, 3))}
                    </>
                  ) : (
                    t.site.noConcerns
                  )}
                </p>
                {result.strengths.length > 0 && (
                  <p>
                    <span className="text-ink-3">{t.site.strengths}:</span> {names(result.strengths)}
                  </p>
                )}
              </div>
              {ev.terrain?.waterEstimated && <p className="text-[13px] text-ink-3">{t.site.waterEstimated}</p>}
            </div>
          </div>

          <div>
            <h4 className="sr-only">{t.site.breakdown}</h4>
            {!result.terrainUsed && (
              <div className="mb-4">
                <Caution alert>{t.site.groundMissing}</Caution>
              </div>
            )}
            <div className="grid gap-x-10 gap-y-6 xl:grid-cols-2">
              {([
                [t.site.groundTitle, TERRAIN_FACTORS],
                [t.site.climateTitle, CLIMATE_FACTORS],
              ] as [string, FactorId[]][]).map(([title, group]) => {
                const items = group.filter((f) => result.weights[f] > 0).sort((a, b) => result.weights[b] - result.weights[a]);
                if (!items.length) return null;
                return (
                  <div key={title}>
                    <h5 className="mb-3 font-semibold">{title}</h5>
                    <ul className="space-y-4">
                      {items.map((f) => {
                        const v = result.sub[f];
                        const known = Number.isFinite(v);
                        return (
                          <li key={f} className="text-[14px]">
                            <div className="flex items-baseline justify-between gap-3">
                              <span>
                                {result.concerns.includes(f) && <Icon name="warning" size={14} className="mr-1.5 inline -translate-y-px text-warn" />}
                                {t.site.factors[f].name} <span className="ml-1 text-[13px] text-ink-3">{t.site.weight(Math.round(result.weights[f] * 100))}</span>
                              </span>
                              <span className="num">{known ? Math.round(v) : '—'}</span>
                            </div>
                            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
                              <div className="h-full rounded-full bg-ink-1" style={{ width: `${known ? v : 0}%` }} />
                            </div>
                            <p className="mt-1.5 text-[13px] text-ink-3">{detailLine(f, ev.stats!.mean, ev.trend!, ev.terrain, t)}</p>
                            {explain && <p className="mt-0.5 text-[13px] text-ink-2">{t.site.factors[f].why}</p>}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
            <div className="mt-5 space-y-1 text-[13px] text-ink-3">
              {samples.length > 1 && (
                <p>
                  {t.site.varies} {t.site.detail.heat(`${fmt(ev.stats.min.hottestHour, 1)}–${fmt(ev.stats.max.hottestHour, 1)}`, `${fmt(ev.stats.min.maxDewPoint, 1)}–${fmt(ev.stats.max.maxDewPoint, 1)}`)}
                </p>
              )}
              {ev.years && <p>{t.site.basis(ev.provenance?.map((p) => t.provenance[p]).join(', ') ?? '', ...ev.years)}</p>}
            </div>
            <div className="mt-4 text-[14px]">
              <button type="button" className="link" aria-expanded={explain} onClick={() => setExplain((x) => !x)}>
                {explain ? t.site.explainHide : t.site.explain}
              </button>
              <details className="mt-2">
                <summary className="link w-fit cursor-pointer list-none">{t.site.methodTitle}</summary>
                <p className="mt-2 max-w-[75ch] text-ink-2">{t.site.method}</p>
              </details>
            </div>
          </div>
        </div>
      )}

      <div className="text-[13px] text-ink-3">
        <h4 className="mb-1.5 font-semibold text-ink-2">{t.site.caveatTitle}</h4>
        <ul className="max-w-[80ch] list-disc space-y-1 pl-4">
          {/* beside the score once there is one */}
          {!(result && ev.stats) && <li>{t.site.seismic}</li>}
          {t.site.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
